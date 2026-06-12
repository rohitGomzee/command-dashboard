'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const data = [
  { strategy: 'Momentum', wins: 45, losses: 8 },
  { strategy: 'Breakout', wins: 38, losses: 12 },
  { strategy: 'Reversal', wins: 29, losses: 15 },
  { strategy: 'Scalping', wins: 52, losses: 6 },
  { strategy: 'Swing', wins: 31, losses: 9 },
];

const COLORS = {
  wins: ['#00dc82', '#00c97a', '#00b570', '#00a166', '#008d5c'],
  losses: ['#ff3b30', '#e6352b', '#cc2f26', '#b32921', '#99231c'],
};

export function PnLDistributionChart() {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical">
        <CartesianGrid strokeDasharray="3 3" stroke="#272735" horizontal={true} vertical={false} />
        <XAxis 
          type="number" 
          stroke="#6b6b7b" 
          fontSize={12}
          tickLine={false}
          axisLine={false}
        />
        <YAxis 
          dataKey="strategy" 
          type="category" 
          stroke="#b0b0c0" 
          fontSize={13}
          tickLine={false}
          axisLine={false}
          width={80}
        />
        <Tooltip
          contentStyle={{
            background: 'rgba(21, 21, 32, 0.95)',
            border: '1px solid #272735',
            borderRadius: '12px',
            padding: '12px 16px',
            backdropFilter: 'blur(24px)',
          }}
          labelStyle={{ color: '#b0b0c0', marginBottom: '8px' }}
        />
        <Bar dataKey="wins" name="Wins" radius={[0, 4, 4, 0]} barSize={20}>
          {data.map((entry, index) => (
            <Cell key={`cell-wins-${index}`} fill={COLORS.wins[index % COLORS.wins.length]} />
          ))}
        </Bar>
        <Bar dataKey="losses" name="Losses" radius={[0, 4, 4, 0]} barSize={20}>
          {data.map((entry, index) => (
            <Cell key={`cell-losses-${index}`} fill={COLORS.losses[index % COLORS.losses.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
