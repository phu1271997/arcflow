// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test, console2} from "forge-std/Test.sol";
import {SalaryStream} from "../src/SalaryStream.sol";

contract SalaryStreamTest is Test {
    SalaryStream public salaryStream;
    address public payer;
    address public recipient;

    function setUp() public {
        salaryStream = new SalaryStream();
        payer = makeAddr("payer");
        recipient = makeAddr("recipient");
        vm.deal(payer, 100 ether);
        vm.deal(recipient, 100 ether);
    }

    function testCreateStream() public {
        uint64 stopTime = uint64(block.timestamp + 1000);
        
        vm.startPrank(payer);
        uint256 streamId = salaryStream.createStream{value: 10 ether}(recipient, stopTime);
        vm.stopPrank();

        assertEq(streamId, 0);
        assertEq(salaryStream.nextStreamId(), 1);

        SalaryStream.Stream memory stream = salaryStream.getStream(streamId);
        assertEq(stream.payer, payer);
        assertEq(stream.recipient, recipient);
        assertEq(stream.deposit, 10 ether);
        assertEq(stream.withdrawn, 0);
        assertEq(stream.startTime, uint64(block.timestamp));
        assertEq(stream.stopTime, stopTime);
        assertTrue(stream.active);

        uint256[] memory outgoing = salaryStream.getOutgoingStreams(payer);
        assertEq(outgoing.length, 1);
        assertEq(outgoing[0], streamId);

        uint256[] memory incoming = salaryStream.getIncomingStreams(recipient);
        assertEq(incoming.length, 1);
        assertEq(incoming[0], streamId);
    }

    function testCreateStreamReverts() public {
        uint64 stopTime = uint64(block.timestamp + 1000);

        vm.startPrank(payer);
        // Zero value
        vm.expectRevert("Deposit must be greater than 0");
        salaryStream.createStream{value: 0}(recipient, stopTime);

        // Recipient is sender
        vm.expectRevert("Recipient cannot be sender");
        salaryStream.createStream{value: 10 ether}(payer, stopTime);

        // Recipient is zero address
        vm.expectRevert("Recipient cannot be zero address");
        salaryStream.createStream{value: 10 ether}(address(0), stopTime);

        // Past stopTime
        vm.expectRevert("Stop time must be in the future");
        salaryStream.createStream{value: 10 ether}(recipient, uint64(block.timestamp));
        vm.stopPrank();
    }

    function testAccrualHalfway() public {
        uint64 stopTime = uint64(block.timestamp + 1000);

        vm.prank(payer);
        uint256 streamId = salaryStream.createStream{value: 10 ether}(recipient, stopTime);

        // Warp to 500 seconds later (halfway)
        vm.warp(block.timestamp + 500);

        assertEq(salaryStream.streamedAmount(streamId), 5 ether);
        assertEq(salaryStream.withdrawable(streamId), 5 ether);
    }

    function testFullWithdrawalAtOrAfterStopTime() public {
        uint64 stopTime = uint64(block.timestamp + 1000);

        vm.prank(payer);
        uint256 streamId = salaryStream.createStream{value: 10 ether}(recipient, stopTime);

        // Warp past stopTime
        vm.warp(block.timestamp + 1000);

        assertEq(salaryStream.streamedAmount(streamId), 10 ether);
        assertEq(salaryStream.withdrawable(streamId), 10 ether);

        uint256 recipientBalBefore = recipient.balance;

        vm.prank(recipient);
        salaryStream.withdraw(streamId);

        assertEq(recipient.balance, recipientBalBefore + 10 ether);
        assertEq(salaryStream.withdrawable(streamId), 0);
        
        SalaryStream.Stream memory stream = salaryStream.getStream(streamId);
        assertEq(stream.withdrawn, 10 ether);

        // Warp even further and ensure no more can be withdrawn
        vm.warp(block.timestamp + 500);
        assertEq(salaryStream.streamedAmount(streamId), 10 ether);
        assertEq(salaryStream.withdrawable(streamId), 0);
    }

    function testPartialWithdrawalMidStream() public {
        uint64 stopTime = uint64(block.timestamp + 1000);

        vm.prank(payer);
        uint256 streamId = salaryStream.createStream{value: 10 ether}(recipient, stopTime);

        // Warp to 500s (50% streamed)
        vm.warp(block.timestamp + 500);

        uint256 recipientBalBefore = recipient.balance;

        vm.prank(recipient);
        salaryStream.withdraw(streamId);

        assertEq(recipient.balance, recipientBalBefore + 5 ether);
        assertEq(salaryStream.withdrawable(streamId), 0);

        // Warp to 750s (75% streamed, meaning 7.5 ether total stream, 2.5 ether new withdrawable)
        vm.warp(block.timestamp + 250);
        assertEq(salaryStream.streamedAmount(streamId), 7.5 ether);
        assertEq(salaryStream.withdrawable(streamId), 2.5 ether);

        vm.prank(recipient);
        salaryStream.withdraw(streamId);

        assertEq(recipient.balance, recipientBalBefore + 7.5 ether);
        assertEq(salaryStream.withdrawable(streamId), 0);
    }

    function testCancelStream() public {
        uint64 stopTime = uint64(block.timestamp + 1000);

        vm.prank(payer);
        uint256 streamId = salaryStream.createStream{value: 10 ether}(recipient, stopTime);

        // Warp to 400s (4 ether streamed)
        vm.warp(block.timestamp + 400);

        uint256 payerBalBefore = payer.balance;
        uint256 recipientBalBefore = recipient.balance;

        // Payer cancels stream
        vm.prank(payer);
        salaryStream.cancelStream(streamId);

        // Stream should be inactive
        SalaryStream.Stream memory stream = salaryStream.getStream(streamId);
        assertFalse(stream.active);

        // Payer gets back 6 ether (deposit - streamed)
        assertEq(payer.balance, payerBalBefore + 6 ether);
        // Recipient gets 4 ether (streamed - withdrawn)
        assertEq(recipient.balance, recipientBalBefore + 4 ether);

        // Further withdrawals or cancellations should revert
        vm.prank(recipient);
        vm.expectRevert("Stream is not active");
        salaryStream.withdraw(streamId);

        vm.prank(payer);
        vm.expectRevert("Stream is not active");
        salaryStream.cancelStream(streamId);
    }

    function testCancelAfterPartialWithdrawal() public {
        uint64 stopTime = uint64(block.timestamp + 1000);

        vm.prank(payer);
        uint256 streamId = salaryStream.createStream{value: 10 ether}(recipient, stopTime);

        // Warp to 400s (4 ether streamed)
        vm.warp(block.timestamp + 400);

        // Recipient withdraws 4 ether
        vm.prank(recipient);
        salaryStream.withdraw(streamId);

        // Warp to 700s (7 ether streamed, 3 ether new withdrawable, 3 ether unstreamed)
        vm.warp(block.timestamp + 300);

        uint256 payerBalBefore = payer.balance;
        uint256 recipientBalBefore = recipient.balance;

        // Recipient cancels
        vm.prank(recipient);
        salaryStream.cancelStream(streamId);

        // Payer gets 3 ether back (10 ether deposit - 7 ether streamed)
        assertEq(payer.balance, payerBalBefore + 3 ether);
        // Recipient gets 3 ether back (7 ether streamed - 4 ether withdrawn)
        assertEq(recipient.balance, recipientBalBefore + 3 ether);
    }
}
