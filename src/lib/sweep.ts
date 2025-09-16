import { ethers } from 'ethers';

export interface SweepResult {
  txHash: string;
  amountSwept: string;
  gasUsed: string;
  finalBalance: string;
}

export async function autoSweep(
  rpcUrl: string,
  privateKeyBytes: Uint8Array,
  destAddress: string
): Promise<SweepResult> {
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const privateKeyHex = '0x' + Array.from(privateKeyBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  const wallet = new ethers.Wallet(privateKeyHex, provider);
  const sourceAddress = wallet.address;

  // Get current balance
  const balance = await provider.getBalance(sourceAddress);
  if (balance === 0n) {
    throw new Error('No funds to sweep');
  }

  // Get current gas price with some buffer
  const feeData = await provider.getFeeData();
  const gasPrice = feeData.gasPrice;

  if (!gasPrice) {
    throw new Error('Could not determine gas price');
  }

  // Estimate gas for a simple transfer (21000 is standard)
  const gasLimit = 21000n;
  const estimatedFee = gasPrice * gasLimit;

  // Add 10% buffer to gas price for faster confirmation
  const adjustedGasPrice = (gasPrice * 110n) / 100n;
  const totalFee = adjustedGasPrice * gasLimit;

  if (balance <= totalFee) {
    throw new Error(`Insufficient balance for gas. Balance: ${ethers.formatEther(balance)} ETH, Required: ${ethers.formatEther(totalFee)} ETH`);
  }

  const amountToSweep = balance - totalFee;

  // Create and send transaction
  const tx = await wallet.sendTransaction({
    to: destAddress,
    value: amountToSweep,
    gasLimit: gasLimit,
    gasPrice: adjustedGasPrice,
  });

  // Wait for confirmation
  const receipt = await tx.wait();

  if (!receipt) {
    throw new Error('Transaction failed to confirm');
  }

  // Get final balance to confirm sweep
  const finalBalance = await provider.getBalance(sourceAddress);
  const actualGasUsed = receipt.gasUsed * receipt.gasPrice;

  return {
    txHash: receipt.hash,
    amountSwept: ethers.formatEther(amountToSweep),
    gasUsed: ethers.formatEther(actualGasUsed),
    finalBalance: ethers.formatEther(finalBalance),
  };
}

export async function getBalance(rpcUrl: string, address: string): Promise<string> {
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const balance = await provider.getBalance(address);
  return ethers.formatEther(balance);
}

export async function waitForFunding(
  rpcUrl: string,
  address: string,
  minAmount: string = '0.001',
  timeoutMs: number = 300000 // 5 minutes
): Promise<string> {
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const minAmountWei = ethers.parseEther(minAmount);
  const startTime = Date.now();

  return new Promise((resolve, reject) => {
    const checkBalance = async () => {
      try {
        const balance = await provider.getBalance(address);

        if (balance >= minAmountWei) {
          resolve(ethers.formatEther(balance));
          return;
        }

        if (Date.now() - startTime > timeoutMs) {
          reject(new Error(`Timeout waiting for funding. Current balance: ${ethers.formatEther(balance)} ETH`));
          return;
        }

        // Check again in 2 seconds
        setTimeout(checkBalance, 2000);
      } catch (error) {
        reject(error);
      }
    };

    checkBalance();
  });
}

export function generateFreshWallet(): { address: string; privateKey: string; mnemonic: string } {
  const wallet = ethers.Wallet.createRandom();
  return {
    address: wallet.address,
    privateKey: wallet.privateKey,
    mnemonic: wallet.mnemonic?.phrase || '',
  };
}