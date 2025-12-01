import { GoogleGenAI, Type } from "@google/genai";
import { MangaStory, Page, Panel } from "../types";

// Initialize Gemini Client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// System instruction for script generation
const SCRIPT_SYSTEM_PROMPT = `
你是一位专业的《哆啦A梦》漫画分镜师。
你的任务是根据用户提供的主题，创作一个有趣的、富有教育意义或搞笑的短篇漫画脚本。
漫画必须包含多个页面，每一页必须严格包含4个分镜（四格漫画风格）。
你需要输出 JSON 格式。

角色设定：
- 哆啦A梦：拥有各种神奇道具的机器猫，热心但有时会好心办坏事。
- 大雄：性格懦弱但善良的小学生，经常闯祸或被欺负。
- 胖虎：孩子王，喜欢欺负人。
- 小夫：爱炫耀的富家子弟。
- 静香：聪明可爱的女同学。

重要规则：
1. 每一页（包括最后一页）必须填满4个分镜。
2. 如果故事在最后一页的前几个分镜结束，剩下的分镜请设计成搞笑的收尾（如大雄哭着跑掉、哆啦A梦无奈叹气、全员大笑等）或者“全剧终”的画面。
3. 故事结构要完整，起承转合自然。

JSON 结构要求：
1. title: 漫画标题
2. pages: 页面数组
   - panels: 包含4个分镜的数组
     - description: 详细的画面描述（中文），用于给画师看。
     - dialogue: 角色的对话（中文），包括说话人和内容。
     - imagePrompt: 专门用于AI绘画的英文提示词。提示词必须包含 'Doraemon manga style', 'simple line art', 'comic book panel' 等关键词，并描述具体的动作和场景。
`;

export const generateMangaScript = async (topic: string): Promise<Omit<MangaStory, 'id' | 'createdAt' | 'isComplete'>> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `主题：${topic}。请生成一份漫画分镜脚本。`,
      config: {
        systemInstruction: SCRIPT_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            pages: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  panels: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        description: { type: Type.STRING },
                        dialogue: { type: Type.STRING },
                        imagePrompt: { type: Type.STRING }
                      },
                      required: ["description", "dialogue", "imagePrompt"]
                    }
                  }
                },
                required: ["panels"]
              }
            }
          },
          required: ["title", "pages"]
        }
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response text");
    
    const json = JSON.parse(text);

    // Transform to our internal type structure with IDs
    const pages: Page[] = json.pages.map((p: any, pIdx: number) => ({
      id: `page-${pIdx}`,
      pageNumber: pIdx + 1,
      imageUrl: undefined,
      isLoading: false,
      panels: p.panels.map((pan: any, panIdx: number) => ({
        id: `panel-${pIdx}-${panIdx}`,
        panelNumber: panIdx + 1,
        description: pan.description,
        dialogue: pan.dialogue,
        imagePrompt: pan.imagePrompt
      }))
    }));

    return {
      title: json.title,
      topic: topic,
      pages: pages
    };

  } catch (error) {
    console.error("Error generating script:", error);
    throw error;
  }
};

export const constructMangaPagePrompt = (panels: Panel[]): string => {
  const panelPrompts = panels.map((p, i) => `Panel ${i + 1}: ${p.imagePrompt}`).join(". ");
  
  return `A 4-panel manga page, standard manga layout. Doraemon art style. 
    The page should be divided into 4 distinct panels.
    Content of panels: ${panelPrompts}.
    Style: Black and white line art with simple flat colors, high quality, comic book style, clear outlines.`;
};

export const generatePageImage = async (panels: Panel[]): Promise<string> => {
  try {
    const fullPrompt = constructMangaPagePrompt(panels);
    
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [{ text: fullPrompt }]
      },
      config: {
        imageConfig: {
            aspectRatio: "4:3", // Horizontal/Standard layout
        }
      }
    });

    for (const part of response.candidates[0].content.parts) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    throw new Error("No image generated");
  } catch (error) {
    console.error("Error generating image:", error);
    throw error;
  }
};