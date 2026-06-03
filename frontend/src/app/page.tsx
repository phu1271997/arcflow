'use client';

import React, { useState, useEffect } from 'react';
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import { formatUnits, parseUnits } from 'viem';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '@/lib/contract';

const shrinkAddress = (addr: string) => addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : '';

interface StreamRowProps {
  id: bigint;
  onRefresh: () => void;
}

// Subcomponent for each Incoming Stream Row
function IncomingStreamRow({ id, onRefresh }: StreamRowProps) {
  const { data: stream, refetch } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getStream',
    args: [id],
    query: {
      refetchInterval: 4000,
    }
  });

  const [now, setNow] = useState<bigint>(BigInt(Math.floor(Date.now() / 1000)));

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(BigInt(Math.floor(Date.now() / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const { writeContract, data: hash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      refetch();
      onRefresh();
    }
  }, [isSuccess]);

  if (!stream) {
    return (
      <div className="animate-pulse bg-slate-900/60 h-24 rounded-2xl border border-slate-800/80 mb-3"></div>
    );
  }

  const { payer, deposit, withdrawn, startTime, stopTime, active } = stream;

  // Live Calculations
  let streamed = 0n;
  if (now <= startTime) {
    streamed = 0n;
  } else if (now >= stopTime) {
    streamed = deposit;
  } else {
    streamed = (deposit * (now - startTime)) / (stopTime - startTime);
  }

  const withdrawable = streamed - withdrawn > 0n ? streamed - withdrawn : 0n;
  const progressPercent = Math.min(100, Math.max(0, Number((streamed * 10000n) / deposit) / 100));

  const handleWithdraw = () => {
    if (withdrawable <= 0n) return;
    writeContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'withdraw',
      args: [id],
    });
  };

  const isCompleted = now >= stopTime;

  return (
    <div className={`p-5 rounded-2xl border bg-slate-900/50 backdrop-blur-sm shadow-xl transition-all duration-300 ${active ? 'border-slate-800 hover:border-violet-500/30' : 'border-slate-900 opacity-60'}`}>
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20">
              Stream #{id.toString()}
            </span>
            {active ? (
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${isCompleted ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'}`}>
                {isCompleted ? 'Completed' : 'Streaming'}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                Cancelled
              </span>
            )}
          </div>
          <p className="text-slate-400 text-sm mt-2">
            Payer: <span className="font-mono text-slate-200">{shrinkAddress(payer)}</span>
          </p>
          <div className="mt-3 text-xs text-slate-500 flex flex-wrap gap-x-4">
            <span>Start: {new Date(Number(startTime) * 1000).toLocaleString()}</span>
            <span>End: {new Date(Number(stopTime) * 1000).toLocaleString()}</span>
          </div>
        </div>

        <div className="text-left md:text-right flex flex-col md:items-end min-w-[200px]">
          <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Live Accrued</span>
          <span className="text-2xl font-mono font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 to-teal-300">
            {parseFloat(formatUnits(streamed, 18)).toFixed(6)} <span className="text-sm font-sans font-normal text-slate-400">USDC</span>
          </span>
          <span className="text-xs text-slate-500 mt-1">
            Total: {parseFloat(formatUnits(deposit, 18)).toFixed(2)} USDC | Withdrawn: {parseFloat(formatUnits(withdrawn, 18)).toFixed(2)} USDC
          </span>
        </div>

        <div className="flex flex-col gap-2 min-w-[120px]">
          <button
            onClick={handleWithdraw}
            disabled={!active || withdrawable === 0n || isPending || isConfirming}
            className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-all duration-300 flex items-center justify-center gap-2 ${
              active && withdrawable > 0n && !isPending && !isConfirming
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 hover:shadow-[0_0_15px_rgba(16,185,129,0.3)]'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
            }`}
          >
            {isPending || isConfirming ? (
              <span className="h-4 w-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></span>
            ) : null}
            Withdraw ({parseFloat(formatUnits(withdrawable, 18)).toFixed(4)} USDC)
          </button>
          
          {hash && (
            <a
              href={`https://testnet.arcscan.app/tx/${hash}`}
              target="_blank"
              rel="noreferrer"
              className="text-center text-xs text-violet-400 hover:text-violet-300 underline"
            >
              View Tx
            </a>
          )}
          {error && <span className="text-[10px] text-rose-400 text-center max-w-[150px] break-words">{error.message.slice(0, 50)}...</span>}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-4 w-full bg-slate-950 rounded-full h-1.5 overflow-hidden">
        <div
          className={`h-full transition-all duration-1000 ${isCompleted ? 'bg-emerald-500' : 'bg-gradient-to-r from-violet-500 to-fuchsia-500'}`}
          style={{ width: `${progressPercent}%` }}
        ></div>
      </div>
    </div>
  );
}

// Subcomponent for each Outgoing Stream Row
function OutgoingStreamRow({ id, onRefresh }: StreamRowProps) {
  const { data: stream, refetch } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getStream',
    args: [id],
    query: {
      refetchInterval: 4000,
    }
  });

  const [now, setNow] = useState<bigint>(BigInt(Math.floor(Date.now() / 1000)));

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(BigInt(Math.floor(Date.now() / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const { writeContract, data: hash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      refetch();
      onRefresh();
    }
  }, [isSuccess]);

  if (!stream) {
    return (
      <div className="animate-pulse bg-slate-900/60 h-24 rounded-2xl border border-slate-800/80 mb-3"></div>
    );
  }

  const { recipient, deposit, withdrawn, startTime, stopTime, active } = stream;

  // Live Calculations
  let streamed = 0n;
  if (now <= startTime) {
    streamed = 0n;
  } else if (now >= stopTime) {
    streamed = deposit;
  } else {
    streamed = (deposit * (now - startTime)) / (stopTime - startTime);
  }

  const remaining = deposit - streamed;
  const progressPercent = Math.min(100, Math.max(0, Number((streamed * 10000n) / deposit) / 100));
  const isCompleted = now >= stopTime;

  const handleCancel = () => {
    if (window.confirm("Are you sure you want to cancel this stream? Any unstreamed USDC will be returned to your wallet, and streamed-but-unwithdrawn USDC will be paid to the recipient.")) {
      writeContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'cancelStream',
        args: [id],
      });
    }
  };

  return (
    <div className={`p-5 rounded-2xl border bg-slate-900/50 backdrop-blur-sm shadow-xl transition-all duration-300 ${active ? 'border-slate-800 hover:border-violet-500/30' : 'border-slate-900 opacity-60'}`}>
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20">
              Stream #{id.toString()}
            </span>
            {active ? (
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${isCompleted ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'}`}>
                {isCompleted ? 'Completed' : 'Streaming'}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                Cancelled
              </span>
            )}
          </div>
          <p className="text-slate-400 text-sm mt-2">
            Recipient: <span className="font-mono text-slate-200">{shrinkAddress(recipient)}</span>
          </p>
          <div className="mt-3 text-xs text-slate-500 flex flex-wrap gap-x-4">
            <span>Start: {new Date(Number(startTime) * 1000).toLocaleString()}</span>
            <span>End: {new Date(Number(stopTime) * 1000).toLocaleString()}</span>
          </div>
        </div>

        <div className="text-left md:text-right flex flex-col md:items-end min-w-[200px]">
          <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Streamed Progress</span>
          <span className="text-xl font-mono font-bold text-slate-200">
            {progressPercent.toFixed(2)}%
          </span>
          <span className="text-xs text-slate-500 mt-1">
            Deposited: {parseFloat(formatUnits(deposit, 18)).toFixed(2)} USDC | Remaining: {parseFloat(formatUnits(remaining, 18)).toFixed(4)} USDC
          </span>
        </div>

        <div className="flex flex-col gap-2 min-w-[120px]">
          <button
            onClick={handleCancel}
            disabled={!active || isPending || isConfirming}
            className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-all duration-300 flex items-center justify-center gap-2 ${
              active && !isPending && !isConfirming
                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30 hover:bg-rose-500 hover:text-slate-950 hover:shadow-[0_0_15px_rgba(239,68,68,0.3)]'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
            }`}
          >
            {isPending || isConfirming ? (
              <span className="h-4 w-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin"></span>
            ) : null}
            Cancel Stream
          </button>
          
          {hash && (
            <a
              href={`https://testnet.arcscan.app/tx/${hash}`}
              target="_blank"
              rel="noreferrer"
              className="text-center text-xs text-violet-400 hover:text-violet-300 underline"
            >
              View Tx
            </a>
          )}
          {error && <span className="text-[10px] text-rose-400 text-center max-w-[150px] break-words">{error.message.slice(0, 50)}...</span>}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-4 w-full bg-slate-950 rounded-full h-1.5 overflow-hidden">
        <div
          className={`h-full transition-all duration-1000 ${isCompleted ? 'bg-emerald-500' : 'bg-gradient-to-r from-violet-500 to-fuchsia-500'}`}
          style={{ width: `${progressPercent}%` }}
        ></div>
      </div>
    </div>
  );
}

// Main Home Page Component
export default function Home() {
  const { address, isConnected } = useAccount();

  // Create Stream Form State
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [durationValue, setDurationValue] = useState('5');
  const [durationUnit, setDurationUnit] = useState('minutes');

  // Load stream lists
  const { data: incomingIds, refetch: refetchIncoming } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getIncomingStreams',
    args: address ? [address] : undefined,
    query: {
      enabled: !!address,
      refetchInterval: 5000,
    }
  });

  const { data: outgoingIds, refetch: refetchOutgoing } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getOutgoingStreams',
    args: address ? [address] : undefined,
    query: {
      enabled: !!address,
      refetchInterval: 5000,
    }
  });

  const refreshAll = () => {
    refetchIncoming();
    refetchOutgoing();
  };

  const { writeContract, data: hash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      setRecipient('');
      setAmount('');
      refreshAll();
    }
  }, [isSuccess]);

  const handleCreateStream = (e: React.FormEvent) => {
    e.preventDefault();
    if (!address) return;
    if (!recipient || !amount || !durationValue) return;

    let multiplier = 60; // minutes
    if (durationUnit === 'hours') multiplier = 3600;
    if (durationUnit === 'days') multiplier = 86400;

    const stopTime = BigInt(Math.floor(Date.now() / 1000) + (parseInt(durationValue) * multiplier));
    const parsedAmount = parseUnits(amount, 18);

    writeContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'createStream',
      args: [recipient as `0x${string}`, stopTime],
      value: parsedAmount,
    });
  };

  return (
    <div className="flex-1 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-900 bg-slate-950/70 backdrop-blur-md sticky top-0 z-50 px-6 py-4">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shadow-lg shadow-violet-600/30">
              <svg className="h-5 w-5 text-slate-100" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 tracking-tight">
              ArcFlow
            </h1>
          </div>
          <ConnectButton />
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 max-w-6xl mx-auto px-6 py-10 w-full">
        <section className="text-center md:text-left mb-12 flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-900 pb-10">
          <div>
            <h2 className="text-4xl font-extrabold text-slate-100 tracking-tight">
              Real-Time USDC Salary Streaming
            </h2>
            <p className="text-slate-400 mt-2 text-lg max-w-2xl">
              Pay and get paid continuously in USDC on Arc Testnet. Funds accrue by the second with zero lockup.
            </p>
          </div>
          <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/80 rounded-2xl p-4 flex gap-8 items-center self-center md:self-auto">
            <div>
              <span className="text-xs text-slate-500 uppercase font-semibold">Incoming</span>
              <p className="text-2xl font-mono font-bold text-emerald-400 mt-0.5">
                {incomingIds ? incomingIds.length : 0} <span className="text-xs text-slate-500 font-sans">Streams</span>
              </p>
            </div>
            <div className="h-8 w-px bg-slate-800"></div>
            <div>
              <span className="text-xs text-slate-500 uppercase font-semibold">Outgoing</span>
              <p className="text-2xl font-mono font-bold text-violet-400 mt-0.5">
                {outgoingIds ? outgoingIds.length : 0} <span className="text-xs text-slate-500 font-sans">Streams</span>
              </p>
            </div>
          </div>
        </section>

        {/* Dashboard Grid */}
        {!isConnected ? (
          <div className="text-center py-20 bg-slate-900/20 backdrop-blur-sm border border-slate-900 rounded-3xl p-8 max-w-lg mx-auto shadow-2xl">
            <div className="h-16 w-16 bg-slate-900 border border-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <svg className="h-8 w-8 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-100">Connect Your Wallet</h3>
            <p className="text-slate-400 text-sm mt-2 mb-6">
              Connect your EVM wallet to start streaming and managing salaries on Arc Testnet.
            </p>
            <div className="flex justify-center">
              <ConnectButton />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Create Stream Form Card */}
            <div className="lg:col-span-1 bg-slate-900/30 backdrop-blur-md border border-slate-800/80 rounded-2xl p-6 shadow-xl h-fit">
              <h3 className="text-lg font-bold text-slate-100 mb-6 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-violet-500"></span>
                Create Stream
              </h3>

              <form onSubmit={handleCreateStream} className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Recipient Address
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="0x..."
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-850 focus:border-violet-500 rounded-xl px-4 py-3 text-slate-200 text-sm font-mono focus:outline-none transition-all duration-200"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Total Amount (USDC)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      step="any"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-850 focus:border-violet-500 rounded-xl pl-4 pr-16 py-3 text-slate-200 text-sm font-mono focus:outline-none transition-all duration-200"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      USDC
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Duration
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      required
                      min="1"
                      value={durationValue}
                      onChange={(e) => setDurationValue(e.target.value)}
                      className="bg-slate-950 border border-slate-850 focus:border-violet-500 rounded-xl px-4 py-3 text-slate-200 text-sm font-mono focus:outline-none transition-all duration-200"
                    />
                    <select
                      value={durationUnit}
                      onChange={(e) => setDurationUnit(e.target.value)}
                      className="bg-slate-950 border border-slate-850 focus:border-violet-500 rounded-xl px-3 py-3 text-slate-200 text-sm focus:outline-none transition-all duration-200"
                    >
                      <option value="minutes">Minutes</option>
                      <option value="hours">Hours</option>
                      <option value="days">Days</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isPending || isConfirming}
                  className="w-full bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-slate-100 py-3.5 rounded-xl font-bold transition-all duration-300 shadow-lg shadow-violet-600/20 hover:shadow-violet-600/40 hover:-translate-y-0.5 flex items-center justify-center gap-2"
                >
                  {isPending || isConfirming ? (
                    <span className="h-5 w-5 border-2 border-slate-100 border-t-transparent rounded-full animate-spin"></span>
                  ) : null}
                  Start Streaming
                </button>

                {hash && (
                  <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-850 flex flex-col items-center gap-2">
                    <span className="text-xs text-slate-400">Transaction Broadcasted</span>
                    <a
                      href={`https://testnet.arcscan.app/tx/${hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-violet-400 hover:text-violet-300 underline font-mono"
                    >
                      {hash.slice(0, 10)}...{hash.slice(-8)}
                    </a>
                  </div>
                )}

                {error && (
                  <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-xl p-3.5 break-words">
                    <p className="font-bold">Error Details:</p>
                    <p className="mt-1">{error.message.slice(0, 80)}...</p>
                  </div>
                )}
              </form>
            </div>

            {/* Streams Lists Container */}
            <div className="lg:col-span-2 space-y-10">
              {/* Incoming Streams Section */}
              <div className="bg-slate-900/10 backdrop-blur-md rounded-2xl p-6 border border-slate-900">
                <h3 className="text-xl font-bold text-slate-100 mb-6 flex items-center gap-3">
                  <svg className="h-5 w-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                  Incoming Streams (Salary to You)
                </h3>

                {!incomingIds || incomingIds.length === 0 ? (
                  <div className="text-center py-10 bg-slate-950/40 border border-slate-900 rounded-2xl">
                    <p className="text-slate-500 text-sm">No incoming salary streams found.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Reverse order to show newest streams at the top */}
                    {[...incomingIds].reverse().map((id) => (
                      <IncomingStreamRow key={id.toString()} id={id} onRefresh={refreshAll} />
                    ))}
                  </div>
                )}
              </div>

              {/* Outgoing Streams Section */}
              <div className="bg-slate-900/10 backdrop-blur-md rounded-2xl p-6 border border-slate-900">
                <h3 className="text-xl font-bold text-slate-100 mb-6 flex items-center gap-3">
                  <svg className="h-5 w-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                  </svg>
                  Outgoing Streams (Salary from You)
                </h3>

                {!outgoingIds || outgoingIds.length === 0 ? (
                  <div className="text-center py-10 bg-slate-950/40 border border-slate-900 rounded-2xl">
                    <p className="text-slate-500 text-sm">No outgoing salary streams found.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {[...outgoingIds].reverse().map((id) => (
                      <OutgoingStreamRow key={id.toString()} id={id} onRefresh={refreshAll} />
                    ))}
                  </div>
                )}
              </div>

              {/* Gas Note */}
              <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-5 flex gap-4 items-start shadow-md">
                <div className="p-2 rounded-lg bg-violet-600/10 text-violet-400 border border-violet-600/20 mt-0.5">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-200">Gas & Faucet Information</h4>
                  <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                    Arc Testnet uses native USDC to pay transaction gas fees. Recipients will need a small balance of USDC in their wallet to withdraw streamed salaries. You can request testnet USDC from the Circle Faucet to cover gas fees.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 py-6 px-6 text-center text-xs text-slate-500">
        <p>© 2026 ArcFlow. Deploying on Arc Testnet. 18-Decimals Native Path.</p>
      </footer>
    </div>
  );
}
