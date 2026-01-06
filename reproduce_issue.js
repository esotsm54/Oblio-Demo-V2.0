async function testChat() {
    const response = await fetch('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            message: "What was the earning this year?"
        })
    });

    const decoder = new TextDecoder();
    // Node.js fetch body is a stream, but we can iterate it
    for await (const chunk of response.body) {
        const text = decoder.decode(chunk);
        console.log(text);
    }
}

testChat();
