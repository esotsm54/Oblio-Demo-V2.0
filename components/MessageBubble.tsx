'use client';

import React from 'react';
import dynamic from 'next/dynamic';

// Dynamically import ChartRenderer with no SSR
const ChartRenderer = dynamic(() => import('./ChartRenderer'), {
  ssr: false,
  loading: () => <div className="w-full h-80 bg-gray-100 animate-pulse rounded-lg"></div>
});

interface MessageBubbleProps {
  content: string;
  type: 'text' | 'html';
  role: 'user' | 'assistant';
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ content, type, role }) => {
  const isUser = role === 'user';

  const renderContent = () => {
    if (type === 'text') {
      return <p className={`whitespace-pre-wrap leading-relaxed ${isUser ? 'text-white/95' : 'text-gray-700'}`}>{content}</p>;
    }

    // Check for custom chart tag: <chart type="..." title="...">JSON_DATA</chart>
    const chartMatch = content.match(/<chart type="([^"]+)"(?: title="([^"]+)")?>([\s\S]*?)<\/chart>/);

    if (chartMatch) {
      const chartType = chartMatch[1];
      const chartTitle = chartMatch[2];
      const jsonString = chartMatch[3];

      let data: any[] = [];
      try {
        data = JSON.parse(jsonString);
      } catch (e) {
        console.error("Failed to parse chart data", e);
        return <div className="text-red-500">Error loading chart data</div>;
      }

      return <ChartRenderer type={chartType} title={chartTitle} data={data} />;
    }

    // Fallback for regular HTML
    return (
      <div
        className="overflow-x-auto"
        dangerouslySetInnerHTML={{ __html: content }}
      />
    );
  };

  const isChart = content.includes('<chart type=');

  return (
    <div className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'} mb-6 group`}>
      <div className={`flex max-w-[85%] md:max-w-[75%] gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>

        {/* Avatar/Icon Placeholder */}
        <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${isUser ? 'bg-indigo-400/20 text-indigo-600' : 'bg-white border border-gray-100 shadow-sm text-indigo-600'}`}>
          {isUser ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
              <path fillRule="evenodd" d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z" clipRule="evenodd" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
              <path fillRule="evenodd" d="M9.315 7.584C12.195 3.883 16.695 1.5 21.75 1.5a.75.75 0 0 1 .75.75c0 5.056-2.383 9.555-6.084 12.436h.067a.75.75 0 0 1 .75.75 4.5 4.5 0 1 1-9 0 .75.75 0 0 1 .75-.75h.067ZM6 20.25a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm9.75 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z" clipRule="evenodd" />
            </svg>
          )}
        </div>

        <div
          className={`
                relative p-5 rounded-3xl shadow-sm
                ${isUser
              ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-tr-sm'
              : 'bg-white border border-gray-100 text-gray-800 rounded-tl-sm'
            }
                ${isChart ? 'w-full md:min-w-[50%]' : ''}
                transition-all duration-200 hover:shadow-md
            `}
        >
          {renderContent()}
        </div>
      </div>
    </div>
  );
};
