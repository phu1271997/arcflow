// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console2} from "forge-std/Script.sol";
import {SalaryStream} from "../src/SalaryStream.sol";

contract DeployScript is Script {
    function run() external {
        vm.startBroadcast();

        SalaryStream salaryStream = new SalaryStream();
        
        console2.log("SalaryStream deployed at:", address(salaryStream));

        vm.stopBroadcast();
    }
}
