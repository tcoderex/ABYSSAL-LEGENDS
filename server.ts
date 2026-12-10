import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.post('/api/generate-art', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(400).json({
          error:
            'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets or upload custom artwork.',
        });
        return;
      }

      const { prompt, aspectRatio = '1:1' } = req.body as {
        prompt?: string;
        aspectRatio?: string;
      };

      if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 4) {
        res.status(400).json({ error: 'A descriptive art prompt is required.' });
        return;
      }

      const allowedRatios = new Set(['1:1', '16:9', '3:4', '4:3', '9:16']);
      const safeRatio = allowedRatios.has(aspectRatio) ? aspectRatio : '1:1';

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              text: `${prompt.trim()}. AAA dark fantasy digital painting, rich brushwork, dramatic lighting, moody atmosphere, no text, no letters, no watermark, no card border.`,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: safeRatio as '1:1' | '16:9' | '3:4' | '4:3' | '9:16',
          },
        },
      });

      let imageDataUrl: string | null = null;
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.thought) continue;
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? 'image/png';
          imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
          break;
        }
      }

      if (!imageDataUrl) {
        res.status(502).json({
          error: 'The image model did not return an image. Please refine your prompt and try again.',
        });
        return;
      }

      res.json({ imageDataUrl });
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : 'Failed to generate artwork via Gemini Image API.';
      const isQuota =
        rawMessage.includes('429') ||
        rawMessage.includes('RESOURCE_EXHAUSTED') ||
        rawMessage.toLowerCase().includes('quota');
      const isAuth = rawMessage.includes('403') || rawMessage.includes('API_KEY');
      const status = isQuota ? 429 : isAuth ? 403 : 500;
      const friendlyMessage = isQuota
        ? 'Gemini image generation quota is currently unavailable on this key. Bundled painted art and custom image uploads remain active.'
        : rawMessage;
      res.status(status).json({ error: friendlyMessage });
    }
  });

  app.post('/api/generate-text', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(400).json({
          error:
            'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable AI card forging.',
        });
        return;
      }

      const { system, prompt } = req.body as { system?: string; prompt?: unknown };
      if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 4) {
        res.status(400).json({ error: 'A prompt is required for AI generation.' });
        return;
      }
      const safeSystem =
        typeof system === 'string' && system.trim().length > 0 ? system.trim() : undefined;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt.trim(),
        config: {
          ...(safeSystem ? { systemInstruction: safeSystem } : {}),
          responseMimeType: 'application/json',
          temperature: 0.95,
        },
      });

      const text = response.text ?? '';
      if (!text.trim()) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      res.json({ text });
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : 'Failed to generate text via Gemini API.';
      const isQuota =
        rawMessage.includes('429') ||
        rawMessage.includes('RESOURCE_EXHAUSTED') ||
        rawMessage.toLowerCase().includes('quota');
      const isAuth = rawMessage.includes('403') || rawMessage.includes('API_KEY');
      const status = isQuota ? 429 : isAuth ? 403 : 500;
      const friendlyMessage = isQuota
        ? 'Gemini text generation quota is currently unavailable on this key. Try again shortly or fill the card in manually.'
        : rawMessage;
      res.status(status).json({ error: friendlyMessage });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Abyssal Legends server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
