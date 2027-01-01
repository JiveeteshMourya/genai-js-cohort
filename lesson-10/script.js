const { parse } = require("dotenv");

console.log("Hey There");

const state = {
    currentAudioObj: null,
};

// generator function
async function* llmStreaming(userText = '') {
    const response = await fetch('https://api.openai.com/v1/response', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
            model: 'gpt-5.6-luna',
            input: userText,
            stream: true,
        }),
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let textContent = '';

    while(true) {
        const {value, done} = await reader.read();
        if(done) break;

        buffer += decoder.decode(value, {stream: true});
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const event of events) {
            const payload = event
                .split('\n')
                .filer((line) => line.startsWith('data: '))
                .map((line) => line.slice(6))
                .join('\n')

            if (!payload || payload === '[DONE]') continue;

            const parsed = JSON.parse(payload);

            if(parse.type === 'response.output_text.delta') {
                textContent += parsed.delta;
                yield {textContent, isFinal: false, delta: parsed.delta};
            }

            if(parsed.type === 'response.output_text.done') {
                textContent = parsed.text ?? textContent;
                yield {textContent, isFinal: true, delta: parsed.delta};
            }
        }
    }
}

async function main() {
    // Speech to Text
    const SpeechRecognition = window.SpeechRecognition;
    const speechRecognition = new SpeechRecognition();
    // console.log(SpeechRecognition);

    speechRecognition.continuous = true;
    speechRecognition.interimResults = false;
    speechRecognition.maxAlternatives = 1;

    speechRecognition.onStart = function () {
        console.log('🎙️ SpeechRecognition has started');
    };

    speechRecognition.onResult = async function (event) {
        const transcript = event.results[event.results.length - 1][0].transcript;
        console.log("User: ", transcript);

        if (state.currentAudioObj) {
            state.currentAudioObj.audio.pause();
            URL.revokeObjectURL(state.currentAudioObj.audioUrl);
        }

        // const textResponse = await llm(transcript);
        // console.log(`Agent: ${textResponse}`);
        // await speak(textResponse);

        for await (const chunk of llmStreaming(transcript)) {
            console.log('Agent chunks: ', chunk.delta);
            speak(chunk.delta);
        }
    };

    speechRecognition.start();
}

main();

async function llm(userText = "") {
    const response = await fetch('https://api.openai.com/v1/responses', {
        method: "POST",
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
            model: 'gpt-5.6-luna',
            input: userText
        }),
    });

    const data = await response.json();

    const textOutput = data.output
        .flatMap((item) => item.content ?? [])
        .find((content) => content.type === 'output_text');

    return textOutput?.text ?? '';
};

async function speak(text = "") {
    const response = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
            'Content-Type': "application/json",
            Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
            model: "gpt-4o-mini-tts",
            voice: "coral",
            input: text,
            instructions: "Speak in a cheerful and positive tone."
        })
    });

    const audioBlob = await response.blob();

    // steps to play audio
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(audioUrl);
    state.currentAudioObj = {
        audioUrl,
        audio
    };

    await audio.play();
    audio.onended = () => {
        state.currentAudioObj = null;
        URL.revokeObjectURL(audioUrl);
    };
}

