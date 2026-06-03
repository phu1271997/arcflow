// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract SalaryStream is ReentrancyGuard {
    struct Stream {
        address payer;
        address recipient;
        uint256 deposit;
        uint256 withdrawn;
        uint64 startTime;
        uint64 stopTime;
        bool active;
    }

    uint256 public nextStreamId;
    mapping(uint256 => Stream) public streams;
    
    mapping(address => uint256[]) private _outgoingStreams;
    mapping(address => uint256[]) private _incomingStreams;

    event StreamCreated(
        uint256 indexed id,
        address indexed payer,
        address indexed recipient,
        uint256 deposit,
        uint64 startTime,
        uint64 stopTime
    );
    event Withdraw(uint256 indexed id, uint256 amount);
    event StreamCancelled(
        uint256 indexed id,
        uint256 payerShare,
        uint256 recipientShare
    );

    function createStream(address recipient, uint64 stopTime) external payable returns (uint256 id) {
        require(msg.value > 0, "Deposit must be greater than 0");
        require(recipient != address(0), "Recipient cannot be zero address");
        require(recipient != msg.sender, "Recipient cannot be sender");
        require(stopTime > block.timestamp, "Stop time must be in the future");

        id = nextStreamId;
        uint64 startTime = uint64(block.timestamp);

        streams[id] = Stream({
            payer: msg.sender,
            recipient: recipient,
            deposit: msg.value,
            withdrawn: 0,
            startTime: startTime,
            stopTime: stopTime,
            active: true
        });

        _outgoingStreams[msg.sender].push(id);
        _incomingStreams[recipient].push(id);

        emit StreamCreated(id, msg.sender, recipient, msg.value, startTime, stopTime);

        nextStreamId++;
        return id;
    }

    function streamedAmount(uint256 id) public view returns (uint256) {
        Stream memory stream = streams[id];
        if (block.timestamp <= stream.startTime) {
            return 0;
        }
        if (block.timestamp >= stream.stopTime) {
            return stream.deposit;
        }
        return (stream.deposit * (block.timestamp - stream.startTime)) / (stream.stopTime - stream.startTime);
    }

    function withdrawable(uint256 id) public view returns (uint256) {
        return streamedAmount(id) - streams[id].withdrawn;
    }

    function withdraw(uint256 id) external nonReentrant {
        Stream storage stream = streams[id];
        require(stream.active, "Stream is not active");
        require(msg.sender == stream.recipient, "Only recipient can withdraw");

        uint256 amount = withdrawable(id);
        require(amount > 0, "No funds withdrawable");

        // Effect
        stream.withdrawn += amount;

        // Interaction
        (bool ok, ) = payable(stream.recipient).call{value: amount}("");
        require(ok, "Withdrawal transfer failed");

        emit Withdraw(id, amount);
    }

    function cancelStream(uint256 id) external nonReentrant {
        Stream storage stream = streams[id];
        require(stream.active, "Stream is not active");
        require(
            msg.sender == stream.payer || msg.sender == stream.recipient,
            "Only payer or recipient can cancel"
        );

        uint256 recipientShare = streamedAmount(id) - stream.withdrawn;
        uint256 payerShare = stream.deposit - streamedAmount(id);

        // Effect
        stream.active = false;
        
        // Ensure withdrawn matches what they took to keep internal consistency
        stream.withdrawn = streamedAmount(id);

        // Interaction
        if (recipientShare > 0) {
            (bool ok, ) = payable(stream.recipient).call{value: recipientShare}("");
            require(ok, "Recipient share refund failed");
        }
        if (payerShare > 0) {
            (bool ok, ) = payable(stream.payer).call{value: payerShare}("");
            require(ok, "Payer share refund failed");
        }

        emit StreamCancelled(id, payerShare, recipientShare);
    }

    function getStream(uint256 id) external view returns (Stream memory) {
        return streams[id];
    }

    function getOutgoingStreams(address payer) external view returns (uint256[] memory) {
        return _outgoingStreams[payer];
    }

    function getIncomingStreams(address recipient) external view returns (uint256[] memory) {
        return _incomingStreams[recipient];
    }
}
