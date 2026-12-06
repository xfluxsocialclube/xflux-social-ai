import { chatStream, getModel, supportsVision } from '../ollama';
import { videoFrames } from '../ai/frames';
import type { MediaItem, TargetPlatform } from './types';

export interface VideoSuggestion { productName: string; categoryName: string; visibleFacts: string[]; caption: string; hashtags: string; platformTargets: TargetPlatform[]; }
const allowedPlatforms: TargetPlatform[] = ['instagram', 'youtube', 'tiktok', 'shopee'];

function parseSuggestion(raw: string): VideoSuggestion {
  const cleaned = raw.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('A IA não retornou uma sugestão estruturada. Tente novamente.');
  const value = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  const platforms = Array.isArray(value.platformTargets) ? value.platformTargets.filter((entry): entry is TargetPlatform => typeof entry === 'string' && allowedPlatforms.includes(entry as TargetPlatform)) : [];
  return {
    productName: typeof value.productName === 'string' ? value.productName.trim() : '',
    categoryName: typeof value.categoryName === 'string' ? value.categoryName.trim() : '',
    visibleFacts: Array.isArray(value.visibleFacts) ? value.visibleFacts.filter((entry): entry is string => typeof entry === 'string').slice(0, 8) : [],
    caption: typeof value.caption === 'string' ? value.caption.trim() : '',
    hashtags: Array.isArray(value.hashtags) ? value.hashtags.filter((entry): entry is string => typeof entry === 'string').slice(0, 12).join(' ') : '',
    platformTargets: platforms,
  };
}

/** Analisa somente quadros amostrados; não afirma compreender o vídeo inteiro. */
export async function analyzeVideoForPreparation(item: MediaItem, file: File): Promise<VideoSuggestion> {
  const model = await getModel();
  if (!model) throw new Error('Configure e selecione um modelo de visão na área de IA antes de analisar.');
  if (!(await supportsVision(model))) throw new Error('O modelo selecionado não oferece suporte a imagens. Escolha um modelo de visão.');
  const frames = await videoFrames(file, 4, 640);
  if (!frames.length) throw new Error('Não foi possível extrair quadros deste vídeo.');
  const prompt = [
    'Analyze only the supplied sampled frames from a product video. You have NOT seen the full video.',
    'Return ONLY valid JSON with keys: productName, categoryName, visibleFacts (array), caption, hashtags (array), platformTargets (array).',
    'Use Brazilian Portuguese. If the product identity is uncertain, leave productName empty and say so in visibleFacts.',
    'Never infer brand, price, discount, specifications, performance, materials, or benefits that are not clearly visible.',
    'Caption must be neutral and based only on visible evidence. Hashtags must be relevant without unsupported claims.',
    'Suggested platformTargets may contain only instagram, youtube, tiktok, shopee; suggest only plausible destinations.',
    'Use empty strings/arrays when uncertain. Do not invent a category.',
    'Original file name: ' + item.name,
    'Existing category id: ' + (item.categoryId || 'none'),
  ].join('\n');
  let raw = '';
  await chatStream({
    model,
    messages: [
      { role: 'system', content: 'You are a cautious media catalog assistant. Follow the JSON schema exactly and never invent product facts.' },
      { role: 'user', content: prompt, images: frames },
    ],
    onToken: (token) => { raw += token; },
  });
  return parseSuggestion(raw);
}