'use client';

import { useState, useRef, useEffect } from 'react';
import { MessageBubble } from '@/components/MessageBubble';

interface Message {
  role: 'user' | 'assistant';
  type: 'text' | 'html';
  content: string;
}

const FILLER_MESSAGES = [
  "Analyzing context...",
  "Consulting knowledge base...",
  "Formulating queries...",
  "Double checking constraints...",
  "Reviewing schema definitions...",
  "Optimizing search strategy...",
  "Verifying data integrity...",
  "Cross-referencing entities..."
];

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [thinkingExplanation, setThinkingExplanation] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);

  // Explanation Queue Logic
  // Queue items can be simple explanation string OR a "final" action container
  type QueueItem =
    | { type: 'explanation'; text: string }
    | { type: 'final'; data: any };

  const explanationQueueRef = useRef<QueueItem[]>([]);
  const isProcessingQueueRef = useRef(false);
  const [isThinkingVisible, setIsThinkingVisible] = useState(false);

  // Track if we are truly waiting for backend (to stop fillers when done)
  const isLoadingRef = useRef(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, thinkingExplanation]);

  // Process the queue
  const processQueue = async () => {
    if (isProcessingQueueRef.current) return;
    isProcessingQueueRef.current = true;

    // Loop until queue empty. Warning: If loading is true but queue empty, we fillers.
    // BUT we must stop if we encounter a 'final' item, process it, and then likely exit?
    // Actually, we just consume the queue.
    while (explanationQueueRef.current.length > 0 || isLoadingRef.current) {
      if (explanationQueueRef.current.length > 0) {
        const nextItem = explanationQueueRef.current.shift();

        if (nextItem && nextItem.type === 'explanation') {
          setThinkingExplanation(nextItem.text);
          await new Promise(resolve => setTimeout(resolve, 5000));
        } else if (nextItem && nextItem.type === 'final') {
          // Execute the final update
          const data = nextItem.data;
          if (data.threadId) {
            setThreadId(data.threadId);
          }
          const newMessages: Message[] = data.content.responses.flatMap((r: any) => {
            const msgs: Message[] = [];
            if (r.text) msgs.push({ role: 'assistant', type: 'text', content: r.text });
            if (r.html) msgs.push({ role: 'assistant', type: 'html', content: r.html });
            return msgs;
          });
          setMessages(prev => [...prev, ...newMessages]);

          // Done. Stop loading state, hide thinking.
          setLoading(false);
          isLoadingRef.current = false;
          setThinkingExplanation(null);
          // We should probably break effectively, as this is the end.
          // But let loop natural exit.
        }
      } else if (isLoadingRef.current) {
        // Queue is empty but we are still loading, show a filler
        const randomFiller = FILLER_MESSAGES[Math.floor(Math.random() * FILLER_MESSAGES.length)];
        setThinkingExplanation(randomFiller);
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }

    setThinkingExplanation(null);
    isProcessingQueueRef.current = false;
  };

  const addToQueue = (item: QueueItem) => {
    explanationQueueRef.current.push(item);
    processQueue();
  };

  useEffect(() => {
    isLoadingRef.current = loading;
    if (loading) {
      processQueue();
    }
    if (loading || explanationQueueRef.current.length > 0 || thinkingExplanation) {
      setIsThinkingVisible(true);
    } else {
      setIsThinkingVisible(false);
    }
  }, [loading, thinkingExplanation]);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage: Message = { role: 'user', type: 'text', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);
    explanationQueueRef.current = [];
    setThinkingExplanation(null);
    setIsThinkingVisible(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessage.content,
          threadId: threadId
        }),
      });

      if (!res.ok) throw new Error('Failed to fetch');
      if (!res.body) throw new Error('No response body');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);

            if (data.type === 'explanation') {
              addToQueue({ type: 'explanation', text: data.content });
            } else if (data.type === 'final') {
              // Instead of setting messages immediately, we queue the final action
              addToQueue({ type: 'final', data: data });
            } else if (data.type === 'error') {
              setMessages(prev => [...prev, { role: 'assistant', type: 'text', content: data.content }]);
              setLoading(false); // Stop on error
            }
          } catch (e) {
            console.error('Error parsing stream line:', e);
          }
        }
      }

    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, { role: 'assistant', type: 'text', content: 'Sorry, something went wrong. Please check your connection or API keys.' }]);
      setLoading(false);
    }
    // Do NOT set loading(false) in finally, because the queue might still be running.
    // The 'final' queue item handler will set it to false.
  };

  return (
    <main className="flex min-h-screen flex-col bg-gradient-to-br from-indigo-50 via-white to-cyan-50 relative selection:bg-indigo-100 selection:text-indigo-900">
      {/* Glass Header */}
      <header className="fixed top-0 left-0 right-0 z-20 backdrop-blur-xl bg-white/70 border-b border-indigo-100/50 shadow-sm transition-all duration-300">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center shadow-indigo-200 shadow-lg">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-white">
                <path fillRule="evenodd" d="M9.315 7.584C12.195 3.883 16.695 1.5 21.75 1.5a.75.75 0 0 1 .75.75c0 5.056-2.383 9.555-6.084 12.436h.067a.75.75 0 0 1 .75.75 4.5 4.5 0 1 1-9 0 .75.75 0 0 1 .75-.75h.067ZM6 20.25a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm9.75 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z" clipRule="evenodd" />
              </svg>
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-gray-900 to-gray-600">Oblio</h1>
          </div>
        </div>
      </header>

      {/* Chat Area */}
      <div className="flex-1 w-full max-w-5xl mx-auto pt-24 pb-32 px-4 sm:px-6">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="w-20 h-20 rounded-3xl bg-indigo-50 flex items-center justify-center mb-2 shadow-inner">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-10 h-10 text-indigo-500">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
              </svg>
            </div>
            <div>
              <h2 className="text-2xl font-semibold text-gray-900">How can I help you today?</h2>
              <p className="text-gray-500 mt-2 max-w-md mx-auto">Ask me about your finances, transactions, or any data you need analyzed.</p>
            </div>
          </div>
        )}

        <div className="space-y-6">
          {messages.map((msg, idx) => (
            <MessageBubble key={idx} {...msg} />
          ))}

          {/* Thinking Bubble */}
          {isThinkingVisible && (
            <div className="flex w-full justify-start mb-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex max-w-[85%] md:max-w-[75%] gap-3 flex-row">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-white border border-gray-100 shadow-sm flex items-center justify-center text-indigo-600 animate-pulse">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                    <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm11.378-3.917c-.89-.777-2.366-.777-3.255 0a.75.75 0 0 1-.988-1.129c1.454-1.272 3.776-1.272 5.23 0 1.513 1.324 1.513 3.518 0 4.842a3.75 3.75 0 0 1-.837.552c-.676.328-1.028.774-1.028 1.152v.202a.75.75 0 0 1-1.5 0v-.202c0-.944.606-1.756 1.49-2.206.34-.173.597-.38.776-.536.89-.777.89-2.036 0-2.813ZM12 18.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z" clipRule="evenodd" />
                  </svg>
                </div>
                <div className="relative p-5 rounded-3xl rounded-tl-sm bg-white border border-indigo-100 text-gray-800 shadow-md flex items-center gap-3">
                  <span className="font-medium text-indigo-600 text-sm tracking-wide uppercase">
                    {thinkingExplanation ? thinkingExplanation : "Thinking"}
                  </span>
                  <div className="flex space-x-1">
                    <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                    <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                    <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce"></div>
                  </div>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Floating Input Area */}
      <div className="fixed bottom-0 left-0 right-0 p-4 pb-6 z-20 bg-gradient-to-t from-slate-50 via-slate-50/80 to-transparent pointer-events-none">
        <div className="max-w-3xl mx-auto pointer-events-auto">
          <form onSubmit={handleSubmit} className="relative group">
            <div className="absolute inset-0 bg-indigo-100 rounded-full blur-md opacity-20 group-hover:opacity-30 transition-opacity"></div>
            <div className="relative flex items-center bg-white rounded-full shadow-lg shadow-indigo-100/50 border border-gray-200 focus-within:ring-4 focus-within:ring-indigo-500/10 focus-within:border-indigo-500/50 transition-all p-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Oblio anything..."
                className="flex-1 p-3 pl-6 bg-transparent border-none outline-none focus:ring-0 text-gray-900 placeholder:text-gray-400 font-medium"
                disabled={loading}
              />
              <button
                type="submit"
                disabled={input.length === 0 || loading}
                className="p-3 bg-indigo-600 text-white rounded-full hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:scale-105 active:scale-95 shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
                </svg>
              </button>
            </div>
          </form>
          <p className="text-center text-xs text-gray-400 mt-3 font-medium">Oblio can make mistakes. Please check important info.</p>
        </div>
      </div>
    </main>
  );
}
