# Neurova — Bhashini translation prototype

The site now uses Bhashini/ULCA text translation for its interface. Translation credentials are read only by the Node server and are never included in `index.html`.

## Run locally

Requires Node.js 18 or later.

1. Copy `.env.example` to `.env` and add your Bhashini/ULCA credentials.
2. Export the variables (or use Node 20+'s `node --env-file=.env server.js`):

   ```sh
   export ULCA_USER_ID="your-user-id"
   export ULCA_API_KEY="your-api-key"
   npm start
   ```

3. Open `http://localhost:3000`, choose a language, and wait for the interface translation. Translations are cached in the browser for that language.

The language menu includes English, Hindi, Assamese, Bengali, Bodo, Manipuri, Mizo, Nepali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, and Odia. Availability depends on the Bhashini translation pipelines enabled for your account and language pair.

## Deploy

This version needs a Node-capable host because GitHub Pages cannot run the credential-protected `/api/translate` server route. Deploy the repository to a Node host, set `ULCA_USER_ID` and `ULCA_API_KEY` as private environment variables in the host settings, and start with `npm start`. Do not commit real credentials or expose them in frontend code. The optional `BHASHINI_CONFIG_URL` environment variable can override the default ULCA pipeline-config URL.

If you only publish `index.html` on GitHub Pages, the language selector cannot call Bhashini until a backend is deployed and the frontend API URL is configured to that backend with appropriate CORS settings.

## Prototype note

Routine checkboxes, sample health values, and the SOS confirmation are demo-only browser behavior. This application does not send emergency alerts and is not medical advice.
