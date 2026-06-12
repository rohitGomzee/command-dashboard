'use client';

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const data = [
  { date: 'Jun 1', winRate: 85 },
  { date: 'Jun 2', winRate: 87 },
  { date: 'Jun 3', winRate: 84 },
  { date: 'Jun 4', winRate: 89 },
  { date: 'Jun 5', winRate: 91 },
  { date: 'Jun 6', winRate: 88 },
  { date: 'Jun 7', winRate: 92 },
  { date: 'Jun 8', winRate: 94 },
  { date: 'Jun 9', winRate: 100 },
];

export function WinRateChart() {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data}>
        <defs>
          <linearGradient id="winRateGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#3884ff" stopOpacity={0.4} />
            <stop offset="95%" stopColor="#3884ff" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#272735" vertical={false} />
        <XAxis 
          dataKey="date" 
          stroke="#6b6b7b" 
          fontSize={12}
          tickLine={false}
          axisLine={false}
        />
        <YAxis 
          stroke="#6b6b7b" 
          fontSize={12}
          tickLine={false}
          axisLine={false}
          domain={[60, 100]}
          tickFormatter={(value) => `${value}%`}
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
          formatter={(value: number) => [`${value}%`, 'Win Rate']}
        />
        <Area
          type="monotone"
          dataKey="winRate"
          stroke="#3884ff"
          strokeWidth={3}
          fill="url(#winRateGradient)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
