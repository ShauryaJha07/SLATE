import React from 'react';

export default function BrandMark({ size = 34, showWordmark = true, light = false }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="10" fill={light ? '#FFFFFF' : '#0B1628'} />
        <path d="M10.5 15L20.5 9.5L29.5 14.5L19.5 20L10.5 15Z" fill="#10B981" />
        <path
          d="M10.5 22L19.5 27L29.5 21.5"
          stroke={light ? '#0B1628' : '#FFFFFF'}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M10.5 27L19.5 32L29.5 26.5"
          stroke="#10B981"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.8"
        />
      </svg>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`text-lg font-extrabold tracking-tight ${
              light ? 'text-white' : 'text-navy-900 dark:text-white'
            }`}
          >
            SLATE
          </span>
        </span>
      )}
    </span>
  );
}
