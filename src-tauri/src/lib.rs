use reqwest::Client;
use serde_json::json;
use tauri_plugin_store::StoreExt;

#[tauri::command]
async fn analyze_canvas_internal(
    handle: tauri::AppHandle,
    image_base64: String, 
    prompt: String
) -> Result<String, String> {
    println!("Backend: analyze_canvas_internal called");
    
    let store = handle.store("settings.json").map_err(|e| {
        println!("Backend Error: Failed to open store: {}", e);
        e.to_string()
    })?;
    
    let api_key = store.get("api_key")
        .and_then(|v| v.as_str().map(|s| s.to_string()))
        .ok_or_else(|| {
            println!("Backend Error: API Key not found in store");
            "API Key not found. Please set it in settings.".to_string()
        })?;

    let provider = store.get("api_provider")
        .and_then(|v| v.as_str().map(|s| s.to_string()))
        .unwrap_or_else(|| "gemini".to_string());

    println!("Backend: Using provider: {}", provider);

    let client = Client::new();

    match provider.as_str() {
        "gemini" => {
            // Using v1 endpoint and gemini-1.5-flash-latest for better compatibility
            let url = format!(
                "https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash-latest:generateContent?key={}",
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

            println!("Backend: Sending request to Gemini (v1/flash-latest)...");
            let response = client
                .post(url)
                .json(&payload)
                .send()
                .await
                .map_err(|e| {
                    println!("Backend Error: Network request failed: {}", e);
                    e.to_string()
                })?;

            if !response.status().is_success() {
                let status = response.status();
                let err_body = response.text().await.unwrap_or_else(|_| "Unknown error".to_string());
                println!("Backend Error: Gemini API returned status {}: {}", status, err_body);
                return Err(format!("Gemini API Error ({}): {}", status, err_body));
            }

            let response_json: serde_json::Value = response.json().await.map_err(|e| {
                println!("Backend Error: Failed to parse Gemini response: {}", e);
                e.to_string()
            })?;
            
            let text = response_json["candidates"][0]["content"]["parts"][0]["text"]
                .as_str()
                .ok_or_else(|| {
                    println!("Backend Error: Failed to extract text from Gemini response. Full response: {:?}", response_json);
                    "Failed to extract text from Gemini response".to_string()
                })?
                .to_string();

            println!("Backend: Gemini response received successfully");
            Ok(text)
        },
        "openai" => {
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

            println!("Backend: Sending request to OpenAI...");
            let response = client
                .post(url)
                .header("Authorization", format!("Bearer {}", api_key))
                .json(&payload)
                .send()
                .await
                .map_err(|e| {
                    println!("Backend Error: OpenAI network request failed: {}", e);
                    e.to_string()
                })?;

            if !response.status().is_success() {
                let status = response.status();
                let err_body = response.text().await.unwrap_or_else(|_| "Unknown error".to_string());
                println!("Backend Error: OpenAI API returned status {}: {}", status, err_body);
                return Err(format!("OpenAI API Error ({}): {}", status, err_body));
            }

            let response_json: serde_json::Value = response.json().await.map_err(|e| {
                println!("Backend Error: Failed to parse OpenAI response: {}", e);
                e.to_string()
            })?;
            let text = response_json["choices"][0]["message"]["content"]
                .as_str()
                .ok_or_else(|| {
                    println!("Backend Error: Failed to extract text from OpenAI response. Full response: {:?}", response_json);
                    "Failed to extract text from OpenAI response".to_string()
                })?
                .to_string();

            println!("Backend: OpenAI response received successfully");
            Ok(text)
        },
        "anthropic" => {
             let url = "https://api.anthropic.com/v1/messages";
            
            let payload = json!({
                "model": "claude-3-5-sonnet-latest",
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

            println!("Backend: Sending request to Anthropic...");
            let response = client
                .post(url)
                .header("x-api-key", api_key)
                .header("anthropic-version", "2023-06-01")
                .header("content-type", "application/json")
                .json(&payload)
                .send()
                .await
                .map_err(|e| {
                    println!("Backend Error: Anthropic network request failed: {}", e);
                    e.to_string()
                })?;

            if !response.status().is_success() {
                let status = response.status();
                let err_body = response.text().await.unwrap_or_else(|_| "Unknown error".to_string());
                println!("Backend Error: Anthropic API returned status {}: {}", status, err_body);
                return Err(format!("Anthropic API Error ({}): {}", status, err_body));
            }

            let response_json: serde_json::Value = response.json().await.map_err(|e| {
                println!("Backend Error: Failed to parse Anthropic response: {}", e);
                e.to_string()
            })?;
            let text = response_json["content"][0]["text"]
                .as_str()
                .ok_or_else(|| {
                    println!("Backend Error: Failed to extract text from Anthropic response. Full response: {:?}", response_json);
                    "Failed to extract text from Anthropic response".to_string()
                })?
                .to_string();

            println!("Backend: Anthropic response received successfully");
            Ok(text)
        },
        _ => {
            println!("Backend Error: Unsupported provider: {}", provider);
            Err("Unsupported provider".to_string())
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .invoke_handler(tauri::generate_handler![analyze_canvas_internal])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
