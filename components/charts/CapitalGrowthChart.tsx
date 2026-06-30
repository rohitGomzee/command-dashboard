'use client';

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area } from 'recharts';

const data = [
  { date: 'May 10', capital: 31500 },
  { date: 'May 12', capital: 33200 },
  { date: 'May 14', capital: 32800 },
  { date: 'May 16', capital: 35100 },
  { date: 'May 18', capital: 36800 },
  { date: 'May 20', capital: 38500 },
  { date: 'May 22', capital: 41200 },
  { date: 'May 24', capital: 43800 },
  { date: 'May 26', capital: 42500 },
  { date: 'May 28', capital: 45900 },
  { date: 'May 30', capital: 48200 },
  { date: 'Jun 01', capital: 51500 },
  { date: 'Jun 03', capital: 54800 },
  { date: 'Jun 05', capital: 58200 },
  { date: 'Jun 07', capital: 62100 },
  { date: 'Jun 09', capital: 68655 },
];

export function CapitalGrowthChart() {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <defs>
          <linearGradient id="capitalGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#00dc82" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#00dc82" stopOpacity={0} />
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
          tickFormatter={(value) => `₹${(value / 1000).toFixed(0)}K`}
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
          formatter={(value) => [typeof value === 'number' ? `₹${value.toLocaleString()}` : '', 'Capital']}
        />
        <Area
          type="monotone"
          dataKey="capital"
          stroke="#00dc82"
          strokeWidth={2}
          fill="url(#capitalGradient)"
        />
        <Line
          type="monotone"
          dataKey="capital"
          stroke="#00dc82"
          strokeWidth={3}
          dot={{ fill: '#00dc82', strokeWidth: 0, r: 4 }}
          activeDot={{ r: 6, strokeWidth: 0 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
