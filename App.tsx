import React, { useState, useEffect } from 'react';
import { AppState, MangaStory, Page, Panel } from './types';
import { generateMangaScript, generatePageImage } from './services/geminiService';
import { saveStory, getAllStories, deleteStory, migrateLegacyStories } from './utils/storage';
import { Button } from './components/Button';
import { BookOpen, Edit, Home, Image as ImageIcon, Trash2, Wand2, ArrowLeft, History, Loader2, Copy, Upload, Clipboard } from 'lucide-react';

export default function App() {
  const [appState, setAppState] = useState<AppState>(AppState.HOME);
  const [currentStory, setCurrentStory] = useState<MangaStory | null>(null);
  const [history, setHistory] = useState<MangaStory[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [topicInput, setTopicInput] = useState('');

  // Load history on mount from IndexedDB (with migration check)
  useEffect(() => {
    const loadHistory = async () => {
      try {
        // Try to migrate old localStorage data first
        await migrateLegacyStories();
        
        // Then load from the new database
        const stories = await getAllStories();
        setHistory(stories);
      } catch (e) {
        console.error("Failed to load history", e);
      }
    };
    loadHistory();
  }, []);

  // --- Handlers ---

  const handleStartScript = async () => {
    if (!topicInput.trim()) return;
    setIsLoading(true);
    setAppState(AppState.GENERATING_SCRIPT);
    
    try {
      const script = await generateMangaScript(topicInput);
      const newStory: MangaStory = {
        id: Date.now().toString(),
        createdAt: Date.now(),
        isComplete: false,
        ...script
      };
      setCurrentStory(newStory);
      await saveStory(newStory);
      setHistory(prev => [newStory, ...prev]);
      setAppState(AppState.EDITING_STORYBOARD);
    } catch (error) {
      alert("生成脚本失败，请重试。" + error);
      setAppState(AppState.HOME);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdatePageImage = async (pageId: string, imageUrl: string) => {
    if (!currentStory) return;

    const newPages = currentStory.pages.map(page => {
      if (page.id !== pageId) return page;
      return { ...page, imageUrl, isLoading: false };
    });

    const updatedStory = { ...currentStory, pages: newPages };
    setCurrentStory(updatedStory);
    
    // Update history and DB
    setHistory(prev => prev.map(s => s.id === updatedStory.id ? updatedStory : s));
    await saveStory(updatedStory);
  };

  const handleGeneratePage = async (page: Page) => {
    if (!currentStory) return;
    
    // Set loading
    const loadingPages = currentStory.pages.map(p => 
        p.id === page.id ? { ...p, isLoading: true } : p
    );
    setCurrentStory({ ...currentStory, pages: loadingPages });

    try {
      const imageUrl = await generatePageImage(page.panels);
      handleUpdatePageImage(page.id, imageUrl);
    } catch (e) {
      console.error(e);
      alert("图片生成失败，请重试");
      // Revert loading
      const revertedPages = currentStory.pages.map(p => 
        p.id === page.id ? { ...p, isLoading: false } : p
      );
      setCurrentStory({ ...currentStory, pages: revertedPages });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>, pageId: string) => {
    const items = e.clipboardData.items;
    
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = (loadEvent) => {
            if (loadEvent.target?.result) {
              handleUpdatePageImage(pageId, loadEvent.target.result as string);
            }
          };
          reader.readAsDataURL(file);
          e.preventDefault(); 
          break; // Only take the first image
        }
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, pageId: string) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onloadend = () => {
          handleUpdatePageImage(pageId, reader.result as string);
      };
      reader.readAsDataURL(file);
  }

  const handleDeleteStory = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if(confirm("确定要删除这本漫画吗？")) {
       await deleteStory(id);
       setHistory(prev => prev.filter(h => h.id !== id));
       if (currentStory?.id === id) {
         setAppState(AppState.HOME);
         setCurrentStory(null);
       }
    }
  }

  const copyScriptToClipboard = (panels: Panel[]) => {
      const scriptText = panels.map((p, i) => 
        `第${i + 1}格\n画面描述：${p.description}\n对白：${p.dialogue}`
      ).join("\n\n");
      
      navigator.clipboard.writeText(scriptText);
      alert("已复制本页分镜脚本！");
  }

  // --- Views ---

  const renderHome = () => (
    <div className="flex flex-col items-center justify-center min-h-[80vh] px-4 space-y-8 animate-fade-in">
      <div className="text-center space-y-4">
        <div className="bg-dora-blue text-white rounded-full p-6 w-24 h-24 mx-auto flex items-center justify-center shadow-lg border-4 border-white">
           <div className="bg-dora-yellow w-8 h-8 rounded-full border-2 border-black" />
        </div>
        <h1 className="text-4xl md:text-6xl font-comic font-bold text-dora-blue tracking-wider">
          哆啦A梦<br/><span className="text-2xl md:text-4xl text-gray-700">漫画生成器</span>
        </h1>
        <p className="text-gray-500 text-lg">输入主题 -> 分解分镜 -> 生成整页漫画</p>
      </div>

      <div className="w-full max-w-xl space-y-4">
        <div className="relative group">
          <input
            type="text"
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
            placeholder="输入一个主题，比如：'大雄的恐龙乐园'..."
            className="w-full p-6 text-xl rounded-3xl border-4 border-dora-blue focus:outline-none focus:ring-4 focus:ring-blue-200 shadow-xl text-gray-700 placeholder-gray-300 transition-all"
            onKeyDown={(e) => e.key === 'Enter' && handleStartScript()}
          />
          <div className="absolute right-3 top-3 bottom-3">
             <Button 
                onClick={handleStartScript} 
                size="lg" 
                disabled={!topicInput.trim()}
                className="h-full aspect-square !rounded-2xl !p-0 flex items-center justify-center"
             >
                <Wand2 size={28} />
             </Button>
          </div>
        </div>
      </div>

      {history.length > 0 && (
        <div className="w-full max-w-4xl mt-12">
           <div className="flex items-center gap-2 mb-4 text-dora-blue font-bold text-xl border-b-2 border-blue-100 pb-2">
             <History size={24} />
             <span>历史作品</span>
           </div>
           <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {history.map(story => (
                <div key={story.id} className="bg-white p-4 rounded-xl shadow-sm border-2 border-gray-100 hover:border-dora-blue transition-colors group cursor-pointer relative" onClick={() => {
                  setCurrentStory(story);
                  setAppState(AppState.READING);
                }}>
                   <h3 className="font-bold text-lg truncate mb-2">{story.title}</h3>
                   <div className="flex justify-between items-center text-sm text-gray-400">
                      <span>{new Date(story.createdAt).toLocaleDateString()}</span>
                      <div className="flex gap-2">
                        <button 
                            className="p-2 hover:bg-red-100 text-red-400 rounded-full relative z-10" 
                            onClick={(e) => handleDeleteStory(story.id, e)}
                            title="删除"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                   </div>
                </div>
              ))}
           </div>
        </div>
      )}
    </div>
  );

  const renderLoading = () => (
     <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6">
        <Loader2 className="animate-spin text-dora-blue w-16 h-16" />
        <h2 className="text-2xl font-bold text-gray-600">哆啦A梦正在构思分镜...</h2>
        <p className="text-gray-400">正在为您拆解故事结构...</p>
     </div>
  );

  const renderStoryboard = () => {
    if (!currentStory) return null;

    return (
      <div className="max-w-6xl mx-auto pb-20">
        <div className="sticky top-0 z-10 bg-[#f0f8ff]/90 backdrop-blur-md py-4 mb-6 border-b border-blue-100 flex justify-between items-center">
           <div>
             <h2 className="text-2xl font-bold text-dora-blue">{currentStory.title}</h2>
             <p className="text-sm text-gray-500 hidden md:block">
               每页包含4个分镜，请生成或粘贴一张包含这些内容的图片。
             </p>
           </div>
           <div className="flex gap-3">
             <Button variant="ghost" onClick={() => setAppState(AppState.HOME)}>返回首页</Button>
             <Button variant="secondary" onClick={() => setAppState(AppState.READING)}>
                <BookOpen size={20} /> 完成预览
             </Button>
           </div>
        </div>

        <div className="space-y-16">
          {currentStory.pages.map((page) => (
            <div key={page.id} className="bg-white rounded-3xl p-6 shadow-xl border-4 border-dora-blue/20">
              <div className="flex items-center gap-3 mb-6 border-b pb-4">
                 <span className="bg-dora-blue text-white font-bold px-4 py-2 rounded-lg text-lg">第 {page.pageNumber} 页</span>
              </div>
              
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left Column: Script Information Consolidated */}
                <div className="flex flex-col h-full">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-gray-700 flex items-center gap-2">
                       <span className="w-2 h-6 bg-dora-blue rounded-full"></span>
                       本页脚本 (4格)
                    </h3>
                    <Button 
                        size="sm" 
                        variant="secondary"
                        onClick={() => copyScriptToClipboard(page.panels)}
                        title="复制中文脚本内容"
                    >
                        <Copy size={16} /> 复制脚本
                    </Button>
                  </div>

                  <div className="bg-blue-50/50 rounded-2xl border-2 border-blue-100 p-6 flex-1">
                     <div className="space-y-6 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                        {page.panels.map((panel, idx) => (
                             <div key={panel.id} className="flex gap-4">
                                <div className="flex-shrink-0 w-8 h-8 bg-blue-200 text-blue-800 rounded-full flex items-center justify-center font-bold text-sm mt-1">
                                    {idx + 1}
                                </div>
                                <div className="space-y-2">
                                    <div>
                                        <span className="text-xs font-bold text-gray-500 uppercase block mb-1">画面</span>
                                        <p className="text-gray-900 leading-relaxed text-sm font-medium">{panel.description}</p>
                                    </div>
                                    <div className="bg-white p-3 rounded-lg border border-blue-100 shadow-sm">
                                        <span className="text-xs font-bold text-blue-400 uppercase block mb-1">对白</span>
                                        <p className="text-gray-800 italic text-sm">"{panel.dialogue}"</p>
                                    </div>
                                </div>
                             </div>
                        ))}
                     </div>
                  </div>
                </div>

                {/* Right Column: Page Image Canvas */}
                <div className="flex flex-col gap-4 items-center">
                   <div className="flex justify-between items-center w-full max-w-[550px]">
                      <h3 className="font-bold text-gray-700 flex items-center gap-2">
                         <span className="w-2 h-6 bg-dora-yellow rounded-full"></span>
                         漫画原稿
                      </h3>
                      <div className="flex gap-2">
                          <Button 
                            size="sm"
                            onClick={() => handleGeneratePage(page)}
                            disabled={page.isLoading}
                          >
                             {page.isLoading ? <Loader2 className="animate-spin" size={16}/> : <Wand2 size={16}/>}
                             自动生成
                          </Button>
                      </div>
                   </div>

                   {/* Paste Area / Image Display - Adaptive Height & Width */}
                   <div 
                      className={`relative w-full max-w-[550px] bg-gray-100 rounded-xl border-4 border-dashed border-gray-300 overflow-hidden group hover:border-dora-blue focus:border-dora-blue focus:ring-4 focus:ring-blue-100 transition-all outline-none cursor-pointer flex flex-col justify-center items-center shadow-inner ${page.imageUrl ? '' : 'aspect-[4/3]'}`}
                      tabIndex={0}
                      onPaste={(e) => handlePaste(e, page.id)}
                      onClick={(e) => e.currentTarget.focus()}
                   >
                      {page.imageUrl ? (
                         <>
                            <img src={page.imageUrl} alt={`Page ${page.pageNumber}`} className="w-full h-auto object-contain bg-white" />
                            {/* Overlay for re-paste */}
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-4 text-white">
                                <p className="font-bold text-lg"><Clipboard className="inline mr-2"/>直接按 Ctrl+V 粘贴新图</p>
                                <label className="cursor-pointer bg-white text-gray-800 px-4 py-2 rounded-full font-bold hover:bg-gray-200 flex items-center gap-2 text-sm">
                                    <Upload size={16}/> 或上传文件
                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFileUpload(e, page.id)} />
                                </label>
                            </div>
                         </>
                      ) : (
                         <div className="text-center p-8 space-y-4 max-w-sm">
                            {page.isLoading ? (
                               <>
                                  <Loader2 className="animate-spin w-12 h-12 text-dora-blue mx-auto" />
                                  <p className="text-gray-500 font-medium">AI正在绘图中...</p>
                               </>
                            ) : (
                               <>
                                  <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center mx-auto text-dora-blue mb-2">
                                     <ImageIcon size={40} />
                                  </div>
                                  <h4 className="text-xl font-bold text-gray-700">暂无图片</h4>
                                  <p className="text-sm text-gray-500">
                                     点击此处，然后按 <b>Ctrl+V</b> 粘贴图片。<br/>
                                     或者点击上方“自动生成”。
                                  </p>
                                  <div className="pt-4 flex justify-center">
                                      <label className="cursor-pointer text-dora-blue hover:text-blue-700 font-bold flex items-center gap-2 text-sm px-4 py-2 rounded-lg hover:bg-blue-50 transition-colors">
                                          <Upload size={16}/> 选择本地文件
                                          <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFileUpload(e, page.id)} />
                                      </label>
                                  </div>
                               </>
                            )}
                         </div>
                      )}
                   </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderReader = () => {
    if (!currentStory) return null;

    return (
      <div className="max-w-4xl mx-auto pb-20">
         <div className="sticky top-0 z-10 bg-[#f0f8ff]/90 backdrop-blur-md py-4 mb-8 border-b border-blue-100 flex justify-between items-center">
           <Button variant="ghost" onClick={() => setAppState(AppState.HOME)}><ArrowLeft size={20}/> 首页</Button>
           <h1 className="text-lg font-bold text-dora-blue truncate max-w-[50%]">{currentStory.title}</h1>
           <Button onClick={() => setAppState(AppState.EDITING_STORYBOARD)}><Edit size={20}/> 编辑</Button>
         </div>

         <div className="space-y-12">
            {currentStory.pages.map((page) => (
              <div key={page.id} className="flex flex-col items-center">
                 {/* Comic Page Image */}
                 <div className="w-full max-w-2xl bg-white shadow-2xl rounded-sm overflow-hidden border border-gray-200">
                     {page.imageUrl ? (
                        <img src={page.imageUrl} className="w-full h-auto block" alt={`Page ${page.pageNumber}`} />
                     ) : (
                        <div className="aspect-[4/3] flex items-center justify-center bg-gray-100 text-gray-400">
                           <p>（第 {page.pageNumber} 页图片缺失）</p>
                        </div>
                     )}
                 </div>
                 {/* Page Number */}
                 <div className="mt-4 text-gray-400 font-medium text-sm tracking-widest">
                    — 第 {page.pageNumber} 页 —
                 </div>
              </div>
            ))}
            
            <div className="p-12 text-center">
               <h3 className="text-2xl font-comic font-bold text-gray-400">THE END</h3>
               <p className="text-gray-400 mt-2 text-sm">Created with Doraemon Manga Generator</p>
            </div>
         </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen font-sans text-gray-800 bg-[#f0f8ff]">
      <div className="container mx-auto px-4 py-6">
        {appState === AppState.HOME && renderHome()}
        {appState === AppState.GENERATING_SCRIPT && renderLoading()}
        {appState === AppState.EDITING_STORYBOARD && renderStoryboard()}
        {appState === AppState.READING && renderReader()}
      </div>
    </div>
  );
}