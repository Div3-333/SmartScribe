import { Tldraw, Editor, createShapeId, TLShapeId } from 'tldraw'
import 'tldraw/tldraw.css'
import './App.css'
import { useState, useCallback, useRef, useEffect } from 'react'
import { invoke } from "@tauri-apps/api/core"
import { LazyStore } from '@tauri-apps/plugin-store'

const store = new LazyStore('settings.json');

type ApiProvider = 'gemini' | 'openai' | 'anthropic';
type Persona = 'language' | 'math' | 'diagram' | 'general';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

function App() {
  const [editor, setEditor] = useState<Editor | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [apiKey, setApiKey] = useState<string | null>(null)
  const [apiProvider, setApiProvider] = useState<ApiProvider>('gemini')
  const [persona, setPersona] = useState<Persona>('language')
  const [showSettings, setShowSettings] = useState(false)
  const [tempKey, setTempKey] = useState('')
  const [tempProvider, setTempProvider] = useState<ApiProvider>('gemini')
  const [memory, setMemory] = useState<Message[]>([])
  const [isStoreReady, setIsStoreReady] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load Settings on startup
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const key = await store.get<string>('api_key');
        const provider = await store.get<ApiProvider>('api_provider');
        const lastPersona = await store.get<Persona>('last_persona');
        
        if (key) {
          console.log("Frontend: API Key loaded");
          setApiKey(key);
        }
        if (provider) {
          console.log("Frontend: Provider loaded:", provider);
          setApiProvider(provider);
          setTempProvider(provider);
        }
        if (lastPersona) setPersona(lastPersona);
      } catch (err) {
        console.error("Failed to load settings:", err);
      } finally {
        setIsStoreReady(true);
      }
    };
    loadSettings();
  }, []);

  const saveSettings = async () => {
    if (!tempKey.trim()) {
      alert("Please enter an API key.");
      return;
    }
    
    try {
      setIsStoreReady(false);
      await store.set('api_key', tempKey);
      await store.set('api_provider', tempProvider);
      await store.save();
      setApiKey(tempKey);
      setApiProvider(tempProvider);
      setShowSettings(false);
      console.log("Frontend: Settings saved successfully");
    } catch (err) {
      console.error("Failed to save settings:", err);
      alert("Failed to save settings. Please check the console for details.");
    } finally {
      setIsStoreReady(true);
    }
  };

  const updatePersona = async (p: Persona) => {
    setPersona(p);
    setMemory([]); // Clear memory on persona switch for fresh context
    try {
      await store.set('last_persona', p);
      await store.save();
    } catch (err) {
      console.error("Failed to save persona:", err);
    }
  };

  const handleMount = useCallback((editor: Editor) => {
    setEditor(editor)
  }, [])

  const processAiResponse = useCallback((response: string) => {
    if (!editor) return;
    console.log("Frontend: Processing AI response:", response);

    const svgRegex = /```svg([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;
    const viewport = editor.getViewportPageBounds();
    let currentX = viewport.maxX + 40;
    let currentY = viewport.minY + 40;

    while ((match = svgRegex.exec(response)) !== null) {
      const textBefore = response.substring(lastIndex, match.index).trim();
      if (textBefore) {
        editor.createShape({
          id: createShapeId(),
          type: 'text',
          x: currentX,
          y: currentY,
          props: { text: textBefore, color: 'blue', font: 'draw', size: 'm' }
        } as any);
        currentY += 100;
      }

      const svgCode = match[1].trim();
      editor.createShape({
        id: createShapeId(),
        type: 'image',
        x: currentX,
        y: currentY,
        props: {
          w: 300,
          h: 300,
          isAnimated: false,
          mimeType: 'image/svg+xml',
          src: `data:image/svg+xml;base64,${btoa(svgCode)}`,
        }
      } as any);
      
      currentY += 320;
      lastIndex = svgRegex.lastIndex;
    }

    const remainingText = response.substring(lastIndex).trim();
    if (remainingText) {
      editor.createShape({
        id: createShapeId(),
        type: 'text',
        x: currentX,
        y: currentY,
        props: { text: remainingText, color: 'blue', font: 'draw', size: 'm' }
      } as any);
    }
  }, [editor]);

  const analyzeCanvas = useCallback(async () => {
    if (!editor || isAnalyzing || !apiKey) return

    const shapeIds = Array.from(editor.getCurrentPageShapeIds())
    if (shapeIds.length === 0) return

    console.log("Frontend: Starting canvas analysis...");
    setIsAnalyzing(true)
    try {
      // Use getSvgString as it's definitely in the v5 types
      const result = await editor.getSvgString(shapeIds as TLShapeId[])
      if (!result || !result.svg) throw new Error("Could not get SVG string")
      
      const svgString = result.svg;
      const width = result.width || 800;
      const height = result.height || 600;

      const svgBase64 = btoa(unescape(encodeURIComponent(svgString)))
      const svgUrl = `data:image/svg+xml;base64,${svgBase64}`

      const img = new Image()
      img.src = svgUrl
      img.onload = async () => {
        console.log("Frontend: SVG image loaded for PNG conversion");
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          console.error("Frontend: Failed to get canvas context");
          setIsAnalyzing(false);
          return;
        }
        
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0)
        
        const pngBase64 = canvas.toDataURL('image/png').split(',')[1]
        console.log("Frontend: PNG conversion complete, invoking backend...");

        try {
          const personaPrompts = {
            language: 'You are "Scribe", a visual language tutor. Correct grammar/handwriting, provide encouraging feedback, and suggest a drill. Use SVGs to circle errors or draw symbols.',
            math: 'You are "Mathemagician Scribe". Help solve handwritten equations, draw geometric diagrams using SVG, and explain mathematical concepts visually.',
            diagram: 'You are "Architect Scribe". Analyze the user\'s diagrams/mindmaps. Suggest improvements, draw connecting elements using SVG, and help structure their ideas.',
            general: 'You are "Scribe", an intelligent whiteboard. Respond to whatever the user draws or writes. Use a mix of text and SVG drawings.'
          };

          const memoryContext = memory.map(m => `${m.role === 'user' ? 'User' : 'Scribe'}: ${m.content}`).join('\n');
          const finalPrompt = `${personaPrompts[persona]}\n\nPrevious context:\n${memoryContext}\n\nUser has updated the whiteboard. Analyze the latest state and respond. If drawing, wrap SVG in \`\`\`svg ... \`\`\`. Keep responses visual and brief.`;

          const response = await invoke<string>("analyze_canvas_internal", {
            imageBase64: pngBase64,
            prompt: finalPrompt
          })

          console.log("Frontend: Backend response received");
          processAiResponse(response);
          
          setMemory(prev => {
            const next: Message[] = [...prev, { role: 'assistant', content: response }];
            return next.slice(-5);
          });

        } catch (error) {
          console.error("Frontend: Backend invocation failed:", error);
          alert(`AI Analysis Error: ${error}`);
        } finally {
          setIsAnalyzing(false)
        }
      }
      img.onerror = (err) => {
        console.error("Frontend: Image loading failed:", err);
        setIsAnalyzing(false);
      }
    } catch (error) {
      console.error("Frontend: Analysis failed:", error)
      setIsAnalyzing(false)
    }
  }, [editor, isAnalyzing, apiKey, persona, memory, processAiResponse])

  useEffect(() => {
    if (!editor || !apiKey) return

    const handleChange = () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      timeoutRef.current = setTimeout(() => {
        analyzeCanvas()
      }, 4000)
    }

    editor.on('change', handleChange)
    return () => {
      editor.off('change', handleChange)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [editor, analyzeCanvas, apiKey])

  if (!isStoreReady) {
    return <div className="loading-screen">Initializing SmartScribe...</div>
  }

  return (
    <div className="whiteboard-container">
      {!apiKey && !showSettings ? (
        <div className="setup-overlay">
          <div className="setup-card">
            <h2>Welcome to SmartScribe</h2>
            <p>Select your AI provider and enter your API key to start scribing.</p>
            
            <select 
              value={tempProvider} 
              onChange={(e) => setTempProvider(e.target.value as ApiProvider)}
              className="provider-select"
            >
              <option value="gemini">Google Gemini (Recommended)</option>
              <option value="openai">OpenAI (GPT-4o)</option>
              <option value="anthropic">Anthropic (Claude 3.5)</option>
            </select>

            <input 
              type="password" 
              placeholder="Enter API Key..." 
              value={tempKey}
              onChange={(e) => setTempKey(e.target.value)}
            />
            
            <button onClick={saveSettings}>Start Scribing</button>
            
            <div className="setup-footer">
              {tempProvider === 'gemini' && <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get a free Gemini key</a>}
              {tempProvider === 'openai' && <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">Get an OpenAI key</a>}
              {tempProvider === 'anthropic' && <a href="https://console.anthropic.com/" target="_blank" rel="noreferrer">Get a Claude key</a>}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="persona-bar">
            <button className={persona === 'language' ? 'active' : ''} onClick={() => updatePersona('language')}>🗣️ Tutor</button>
            <button className={persona === 'math' ? 'active' : ''} onClick={() => updatePersona('math')}>🔢 Math</button>
            <button className={persona === 'diagram' ? 'active' : ''} onClick={() => updatePersona('diagram')}>🏗️ Architect</button>
            <button className={persona === 'general' ? 'active' : ''} onClick={() => updatePersona('general')}>✨ Scribe</button>
          </div>

          <Tldraw 
            persistenceKey="smartscribe-whiteboard" 
            onMount={handleMount}
            autoFocus
          />
          
          <button className="settings-toggle" onClick={() => {
            setTempKey(apiKey || '');
            setTempProvider(apiProvider);
            setShowSettings(!showSettings);
          }}>
            ⚙️
          </button>

          {showSettings && (
            <div className="settings-modal">
              <h3>Settings</h3>
              <label>Provider:</label>
              <select 
                value={tempProvider} 
                onChange={(e) => setTempProvider(e.target.value as ApiProvider)}
                className="provider-select"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
              </select>

              <label>API Key:</label>
              <input 
                type="password" 
                value={tempKey}
                onChange={(e) => setTempKey(e.target.value)}
              />
              <div className="modal-actions">
                <button onClick={saveSettings}>Save</button>
                <button onClick={() => setShowSettings(false)}>Close</button>
              </div>
            </div>
          )}

          {isAnalyzing && (
            <div className="status-indicator">
              {persona.charAt(0).toUpperCase() + persona.slice(1)} Scribe is thinking...
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default App
