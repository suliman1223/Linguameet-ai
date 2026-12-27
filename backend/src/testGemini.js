const path = require('path');

require('dotenv').config({
    path: path.resolve(__dirname, '../.env')
});

const { translate } = require('./controllers/translation');

console.log(
    "Gemini API Key Loaded:",
    Boolean(process.env.GEMINI_API_KEY)
);

console.log(
    "Gemini Model:",
    process.env.GEMINI_MODEL
);

async function testGemini() {
    try {
        console.log("Testing Urdu to German...");

        const german = await translate(
            "آپ کیسے ہیں؟",
            "ur",
            "de"
        );

        console.log("German:", german);

        console.log("Testing German to Urdu...");

        const urdu = await translate(
            "Wie geht es Ihnen?",
            "de",
            "ur"
        );

        console.log("Urdu:", urdu);

    } catch (error) {
        console.error("Translation Error:", error.message);
    }
}

testGemini();