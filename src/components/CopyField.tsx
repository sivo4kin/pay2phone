import { useState } from 'react';

interface CopyFieldProps {
  label: string;
  value: string;
  className?: string;
  truncate?: boolean;
}

export function CopyField({ label, value, className = '', truncate = false }: CopyFieldProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  const displayValue = truncate && value.length > 20
    ? `${value.slice(0, 10)}...${value.slice(-10)}`
    : value;

  return (
    <div className={`border rounded-lg p-3 ${className}`}>
      <div className="flex justify-between items-center mb-1">
        <label className="text-sm font-medium text-gray-700">{label}</label>
        <button
          onClick={handleCopy}
          className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors"
        >
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <div className="text-sm text-gray-900 font-mono break-all">
        {displayValue}
      </div>
    </div>
  );
}