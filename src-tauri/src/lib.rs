use serde::{Deserialize, Serialize};
use reqwest::Client;
use serde_json::json;
use tauri::Manager;
use tauri_plugin_store::StoreExt;

#[tauri::command]
pub async fn analyze_canvas(
    handle: tauri::AppHandle,
    image_base64: String, 
    prompt: String
) -> Result<String, String> {
    // 1. Get API Key & Provider from Store
    let stores = handle.store("settings.json");
    let api_key = stores.get("api_key")
        .and_then(|v| v.as_str().map(|s| s.to_string()))
        .ok_or("API Key not found. Please set it in settings.")?;

    let provider = stores.get("api_provider")
        .and_then(|v| v.as_str().map(|s| s.to_string()))
        .unwrap_or_else(|| "gemini".to_string());

    let client = Client::new();

    match provider.as_str() {
        "gemini" => {
            let url = format!(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={}",
                api_key
            );

            let payload = json!({
                "contents": [{
                    "parts": [
                        {"text": prompt},
                        {
                            "inline_data": {
                                "mime_type": "image/png",
                                "data": image_base64
                            }
                        }
                    ]
                }],
                "generationConfig": {
                    "temperature": 0.4,
                    "topP": 1,
                    "topK": 32,
                    "maxOutputTokens": 2048,
                }
            });

            let response = client
                .post(url)
                .json(&payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;

            if !response.status().is_success() {
                let err_body = response.text().await.unwrap_or_else(|_| "Unknown error".to_string());
                return Err(format!("Gemini API Error: {}", err_body));
            }

            let response_json: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
            
            let text = response_json["candidates"][0]["content"]["parts"][0]["text"]
                .as_str()
                .ok_or("Failed to extract text from Gemini response")?
                .to_string();

            Ok(text)
        },
        "openai" => {
            // Note: In a production app, we would use gpt-4o for vision
            let url = "https://api.openai.com/v1/chat/completions";
            
            let payload = json!({
                "model": "gpt-4o",
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            { "type": "text", "text": prompt },
                            {
                                "type": "image_url",
                                "image_url": {
                                    "url": format!("data:image/png;base64,{}", image_base64)
                                }
                            }
                        ]
                    }
                ],
                "max_tokens": 1000
            });

            let response = client
                .post(url)
                .header("Authorization", format!("Bearer {}", api_key))
                .json(&payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;

            if !response.status().is_success() {
                let err_body = response.text().await.unwrap_or_else(|_| "Unknown error".to_string());
                return Err(format!("OpenAI API Error: {}", err_body));
            }

            let response_json: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
            let text = response_json["choices"][0]["message"]["content"]
                .as_str()
                .ok_or("Failed to extract text from OpenAI response")?
                .to_string();

            Ok(text)
        },
        "anthropic" => {
             let url = "https://api.anthropic.com/v1/messages";
            
            let payload = json!({
                "model": "claude-3-5-sonnet-20240620",
                "max_tokens": 1000,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "image",
                                "source": {
                                    "type": "base64",
                                    "media_type": "image/png",
                                    "data": image_base64
                                }
                            },
                            { "type": "text", "text": prompt }
                        ]
                    }
                ]
            });

            let response = client
                .post(url)
                .header("x-api-key", api_key)
                .header("anthropic-version", "2023-06-01")
                .header("content-type", "application/json")
                .json(&payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;

            if !response.status().is_success() {
                let err_body = response.text().await.unwrap_or_else(|_| "Unknown error".to_string());
                return Err(format!("Anthropic API Error: {}", err_body));
            }

            let response_json: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
            let text = response_json["content"][0]["text"]
                .as_str()
                .ok_or("Failed to extract text from Anthropic response")?
                .to_string();

            Ok(text)
        },
        _ => Err("Unsupported provider".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .invoke_handler(tauri::generate_handler![analyze_canvas])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
