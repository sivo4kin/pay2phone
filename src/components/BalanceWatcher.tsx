import { useState, useEffect } from 'react';
import { getBalance } from '../lib/sweep';

interface BalanceWatcherProps {
  address: string;
  rpcUrl: string;
  onBalanceChange?: (balance: string) => void;
  refreshInterval?: number;
}

export function BalanceWatcher({
  address,
  rpcUrl,
  onBalanceChange,
  refreshInterval = 5000
}: BalanceWatcherProps) {
  const [balance, setBalance] = useState<string>('0');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    const fetchBalance = async () => {
      try {
        setError('');
        const newBalance = await getBalance(rpcUrl, address);
        setBalance(newBalance);
        setLoading(false);
        onBalanceChange?.(newBalance);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch balance');
        setLoading(false);
      }
    };

    fetchBalance();
    intervalId = setInterval(fetchBalance, refreshInterval);

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [address, rpcUrl, onBalanceChange, refreshInterval]);

  if (loading) {
    return (
      <div className="flex items-center space-x-2 text-gray-600">
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
        <span className="text-sm">Loading balance...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-red-600 text-sm">
        Error: {error}
      </div>
    );
  }

  const balanceNum = parseFloat(balance);
  const isZero = balanceNum === 0;
  const isClaimed = balanceNum > 0; // Show as claimed if there was a balance

  return (
    <div className="flex items-center space-x-2">
      <div className={`w-3 h-3 rounded-full ${isZero ? 'bg-gray-400' : 'bg-green-500'}`}></div>
      <span className="font-medium">
        {parseFloat(balance).toFixed(6)} ETH
      </span>
      {isZero && (
        <span className="text-xs text-gray-500">(Awaiting funding or claimed)</span>
      )}
    </div>
  );
}