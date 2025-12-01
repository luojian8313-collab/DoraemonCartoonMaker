import { GoogleGenAI, Type } from "@google/genai";
import { MangaStory, Page, Panel } from "../types";

// Initialize Gemini Client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// System instruction for script generation
const SCRIPT_SYSTEM_PROMPT = `
你是一位专业的《哆啦A梦》漫画分镜师。
你的任务是根据用户提供的主题，创作一个适合**小学高年级（10-14岁）**阅读的短篇漫画脚本。

**核心要求：**
1. **受众定位**：对话风格要自然流畅，符合高年级小学生的认知水平，避免过于低幼的用语（如滥用叠词）。
2. **故事深度**：故事不仅仅是搞笑，应当具有一定的**寓意或教育深度**。可以探讨友情、诚实、责任感、环保、科技的双刃剑效应等主题。
3. **经典结构**：
   - 起因：大雄遇到困难或产生某种欲望。
   - 发展：哆啦A梦拿出神奇道具解决暂时的问题。
   - 转折（高潮）：大雄滥用道具或因得意忘形导致局面失控。
   - 结局：通过努力解决危机，大雄获得反思或成长（或者是经典的搞笑倒霉结局）。

**角色设定：**
- 哆啦A梦：理性但心软的监护者，经常吐槽大雄但关键时刻很靠谱。
- 大雄：虽然缺点多，但心地善良，富有同情心，偶尔会有高光时刻。
- 胖虎：霸道但讲义气。
- 小夫：虚荣且圆滑。
- 静香：温柔聪明，是大雄的憧憬对象。

**技术规则：**
1. **必须分多页**：根据故事长短，通常设计2-5页。
2. **严格四格**：每一页（包括最后一页）必须填满4个分镜。
3. **收尾完整**：如果故事在最后一页的第2或3格结束，后续分镜请设计有趣的“尾声”或“彩蛋”填满四格（例如哆啦A梦对着镜头无奈耸肩，或者全员大笑），**绝对不要留空**。
4. **输出 JSON**：严格按照下方 Schema 输出。

**JSON 结构要求：**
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
      contents: `主题：${topic}。请生成一份有深度、适合小学高年级阅读的漫画分镜脚本。`,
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
