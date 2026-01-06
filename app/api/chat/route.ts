import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import { query } from '@/lib/db';
import fs from 'fs/promises';
import path from 'path';

// Helper for appending to log file
async function logToConversation(step: string, data: any) {
    const logEntry = `\n[${new Date().toISOString()}] --- ${step} ---\n${typeof data === 'string' ? data : JSON.stringify(data, null, 2)}\n`;
    try {
        await fs.mkdir(path.dirname(path.join(process.cwd(), 'conversation.log')), { recursive: true });
        await fs.appendFile(path.join(process.cwd(), 'conversation.log'), logEntry);
    } catch (err) {
        console.error('Failed to write to conversation.log:', err);
    }
}

export async function POST(req: Request) {
    const { message, threadId } = await req.json();

    const apiKey = process.env.OPENAI_API_KEY;
    // const queryAssistantId = process.env.OPENAI_QUERY_CREATER_ASSISTANT_ID;
    const queryAssistantId = 'asst_5Ujj3OLa0xAZhymvveJKUQUG'; // Hardcoded as per user request
    const finalAssistantId = process.env.OPENAI_ASSISTANT_ID;

    if (!apiKey || !queryAssistantId || !finalAssistantId) {
        return NextResponse.json({
            responses: [{ text: "Please set your OpenAI API Key and Assistant IDs in the .env file." }]
        });
    }

    const openai = new OpenAI({ apiKey });

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
        async start(controller) {
            const sendExplanation = (text: string) => {
                controller.enqueue(encoder.encode(JSON.stringify({
                    type: 'explanation',
                    content: text
                }) + '\n'));
            };

            try {
                sendExplanation("Analyzing question...");
                // --- Step 1: Query Creator Assistant ---
                sendExplanation("Generating queries...");
                // Create a temporary thread for the query creator
                const queryThread = await openai.beta.threads.create();

                await openai.beta.threads.messages.create(queryThread.id, {
                    role: "user",
                    content: message
                });

                await logToConversation('User Message', message);

                let keepGoing = true;
                let iterations = 0;
                const MAX_ITERATIONS = 5;
                const allQueryResults = [];

                while (keepGoing && iterations < MAX_ITERATIONS) {
                    iterations++;

                    const queryRun = await openai.beta.threads.runs.createAndPoll(queryThread.id, {
                        assistant_id: queryAssistantId,
                        additional_instructions: `
                        Please output valid JSON with the following structure:
                        {
                            "queries": [
                                { "query": "SQL QUERY", "explanation": "Brief explanation of what this specific query is checking" }
                            ],
                            "isDone": boolean
                        }
                        IMPORTANT: 
                        1. You MUST use the schema "oblio_ledger" for all tables.
                        2. The main table is "oblio_ledger.transactions". do NOT use "public.transactions".
                        3. "oblio_ledger.transactions" has columns: "id", "txn_date", "total_amount", "status", "currency".
                        4. "oblio_ledger.transaction_lines" has columns: "id", "transaction_id", "amount", "description".
                        
                        ALWAYS qualify table names with "oblio_ledger". Example: "SELECT * FROM oblio_ledger.transactions".
                        
                        Set "isDone" to true if you have sufficient information or if you have generated the final set of queries.
                        Set "isDone" to false if you need to see the results of these queries to generate more queries.
                        `
                    });

                    if (queryRun.status !== 'completed') {
                        throw new Error(`Query Creator run failed: ${queryRun.status}`);
                    }

                    const queryMessages = await openai.beta.threads.messages.list(queryThread.id);
                    const queryResponseMsg = queryMessages.data
                        .filter(msg => msg.role === 'assistant' && msg.run_id === queryRun.id)
                        .shift();

                    if (!queryResponseMsg || !queryResponseMsg.content[0] || queryResponseMsg.content[0].type !== 'text') {
                        throw new Error("Invalid response from Query Creator");
                    }

                    const queryResponseText = queryResponseMsg.content[0].text.value;
                    const cleanJson = queryResponseText.replace(/```json\n?|\n?```/g, '').trim();

                    let parsedQueryResponse: { queries: { query: string, explanation: string }[], isDone: boolean };
                    try {
                        parsedQueryResponse = JSON.parse(cleanJson);
                    } catch (e) {
                        console.error("Failed to parse Query Creator JSON:", queryResponseText);
                        // Fallback
                        parsedQueryResponse = { queries: [], isDone: true };
                    }

                    await logToConversation('Query Creator Response', parsedQueryResponse);

                    // Execute Queries
                    const currentStepResults = [];
                    if (parsedQueryResponse.queries && Array.isArray(parsedQueryResponse.queries)) {
                        for (const qObj of parsedQueryResponse.queries) {
                            // Send Explanation to Client
                            if (qObj.explanation) {
                                sendExplanation(qObj.explanation);
                            } else {
                                sendExplanation("Executing query...");
                            }

                            try {
                                const result = await query(qObj.query);
                                currentStepResults.push({ query: qObj.query, result: result.rows });
                            } catch (dbError: any) {
                                console.error(`Query failed: ${qObj.query}`, dbError);
                                currentStepResults.push({
                                    query: qObj.query,
                                    error: typeof dbError === 'object' ? JSON.stringify(dbError, Object.getOwnPropertyNames(dbError)) : String(dbError)
                                });
                            }
                        }
                    }

                    allQueryResults.push(...currentStepResults);
                    await logToConversation('SQL Query Execution', currentStepResults);

                    if (parsedQueryResponse.isDone) {
                        keepGoing = false;
                    } else {
                        // Feed results back to Query Creator for next iteration
                        await openai.beta.threads.messages.create(queryThread.id, {
                            role: "user",
                            content: `Query Results: ${JSON.stringify(currentStepResults)}`
                        });
                    }
                }

                // --- Step 2: Final Assistant ---
                sendExplanation("Formulating response...");
                // Use the provided threadId or create a new one for the main conversation
                let mainThreadId = threadId;
                if (!mainThreadId) {
                    const thread = await openai.beta.threads.create();
                    mainThreadId = thread.id;
                }

                console.log("DEBUG: All Query Results:", JSON.stringify(allQueryResults, null, 2));

                // Construct message with context
                const contextMessage = `
User Question: ${message}

All Query Results from Database:
${JSON.stringify(allQueryResults, null, 2)}

Please use these results to answer the user's question.
`;

                await openai.beta.threads.messages.create(mainThreadId, {
                    role: "user",
                    content: contextMessage
                });

                const finalRun = await openai.beta.threads.runs.createAndPoll(mainThreadId, {
                    assistant_id: finalAssistantId,
                    additional_instructions: `Please output valid JSON.
      
      For CHARTS, do NOT use HTML canvas or scripts. Instead, use this specific format inside the "html" field:
      <chart type="bar|line|pie" title="Chart Title">
      [
        {"label": "Label1", "value": 10},
        {"label": "Label2", "value": 20}
      ]
      </chart>
      
      Supported types: bar, line, pie.
      The content inside <chart> MUST be a valid JSON array of objects with "label" and "value" keys.
      `,
                });

                if (finalRun.status !== 'completed') {
                    throw new Error(`Final Assistant run failed: ${finalRun.status}`);
                }

                const finalMessages = await openai.beta.threads.messages.list(mainThreadId);
                const finalResponseMsg = finalMessages.data
                    .filter(msg => msg.role === 'assistant' && msg.run_id === finalRun.id)
                    .shift();

                if (!finalResponseMsg || !finalResponseMsg.content[0] || finalResponseMsg.content[0].type !== 'text') {
                    throw new Error("Invalid response from Final Assistant");
                }

                const finalResponseText = finalResponseMsg.content[0].text.value;
                const cleanFinalJson = finalResponseText.replace(/```json\n?|\n?```/g, '').trim();

                let parsedFinalResponse;
                try {
                    parsedFinalResponse = JSON.parse(cleanFinalJson);
                } catch (e) {
                    parsedFinalResponse = { responses: [{ text: finalResponseText }] };
                }

                await logToConversation('Final Assistant Response', parsedFinalResponse);

                // Send Final Response to Client
                controller.enqueue(encoder.encode(JSON.stringify({
                    type: 'final',
                    content: parsedFinalResponse,
                    threadId: mainThreadId
                }) + '\n'));

            } catch (error: any) {
                console.error('Stream Error:', error);
                controller.enqueue(encoder.encode(JSON.stringify({
                    type: 'error',
                    content: "An error occurred while processing your request."
                }) + '\n'));
            } finally {
                controller.close();
            }
        }
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'application/x-ndjson',
            'Transfer-Encoding': 'chunked'
        }
    });
}
