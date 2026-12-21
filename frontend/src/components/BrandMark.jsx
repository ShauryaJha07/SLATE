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
        <rect
          width="40"
          height="40"
          rx="10"
          className={light ? 'fill-white' : 'fill-[#111111] dark:fill-[#F4F4F5]'}
        />
        <path
          d="M10.5 15L20 10L29.5 15L20 20L10.5 15Z"
          className={light ? 'fill-[#111111]' : 'fill-white dark:fill-[#111111]'}
        />
        <path
          d="M10.5 21.5L20 26.5L29.5 21.5"
          className={light ? 'stroke-[#111111]' : 'stroke-white dark:stroke-[#111111]'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.6"
        />
        <path
          d="M10.5 27L20 32L29.5 27"
          stroke="#16A34A"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`text-[15px] font-semibold tracking-[-0.02em] ${
              light ? 'text-white' : 'text-[#111111] dark:text-white'
            }`}
          >
            SLATE
          </span>
        </span>
      )}
    </span>
  );
}
