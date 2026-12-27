//! Citation lookup: fetches a web page's HTML for the research panel's metadata reader.
//! The webview cannot fetch arbitrary sites (CORS), so the request runs here, limited to http(s).

use base64::Engine as _;
use serde::Serialize;
use std::io::Read;
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(12);
const MAX_REDIRECTS: u32 = 5;
const MAX_BYTES: u64 = 3 * 1024 * 1024;
const USER_AGENT: &str = "WritingSoftware/0.1 (citation lookup)";
const ACCEPT: &str = "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5";

fn check_url(url: &str) -> Result<(), String> {
    let rest = if url
        .get(..8)
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case("https://"))
    {
        &url[8..]
    } else if url
        .get(..7)
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case("http://"))
    {
        &url[7..]
    } else {
        return Err("Only http and https addresses can be looked up".into());
    };
    if rest.is_empty() || rest.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("That web address isn't valid".into());
    }
    Ok(())
}

/// A page as it was sent. The app reads its letters (src/research/lookup.ts): it knows every character set.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    content_type: Option<String>,
    base64: String,
}

fn fetch(url: &str) -> Result<Page, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout(TIMEOUT)
        .redirects(MAX_REDIRECTS)
        .user_agent(USER_AGENT)
        .build();
    let response = match agent.get(url).set("Accept", ACCEPT).call() {
        Ok(response) => response,
        Err(ureq::Error::Status(code, _)) => {
            return Err(format!("The site answered with HTTP {code}"))
        }
        Err(_) => {
            return Err(
                "Couldn't reach that address. Check the web address and your connection.".into(),
            )
        }
    };
    let content_type = response.header("content-type").map(str::to_owned);
    let mut body = Vec::new();
    response
        .into_reader()
        .take(MAX_BYTES)
        .read_to_end(&mut body)
        .map_err(|_| "The page could not be read".to_string())?;
    let base64 = base64::engine::general_purpose::STANDARD.encode(&body);
    Ok(Page { content_type, base64 })
}

#[tauri::command]
pub async fn lookup_fetch(url: String) -> Result<Page, String> {
    check_url(&url)?;
    tauri::async_runtime::spawn_blocking(move || fetch(&url))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{check_url, fetch};
    use base64::Engine;
    use std::io::{Read, Write};

    /// An ISO-8859-1 page served from this Mac: its letters must reach the app as they were sent.
    #[test]
    fn a_page_that_is_not_utf8_reaches_the_app_with_its_letters() {
        let page: &[u8] = b"<title>Les Ann\xe9es</title><meta name=\"author\" content=\"Jos\xe9 Garc\xeda\">";
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            stream.read(&mut [0; 4096]).unwrap();
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=ISO-8859-1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                page.len()
            );
            stream.write_all(head.as_bytes()).unwrap();
            stream.write_all(page).unwrap();
        });

        let got = serde_json::to_value(fetch(&url).unwrap()).unwrap();

        server.join().unwrap();
        let sent = base64::engine::general_purpose::STANDARD.encode(page);
        assert_eq!(got["base64"], sent.as_str(), "the app got {got}");
        assert_eq!(got["contentType"], "text/html; charset=ISO-8859-1");
    }

    #[test]
    fn rejects_non_web_schemes_without_network() {
        for url in [
            "file:///etc/passwd",
            "javascript:x",
            "ftp://example.com",
            "data:text/html,hi",
            "http://",
            "https://exa mple.com",
        ] {
            assert!(check_url(url).is_err(), "{url} should be rejected");
        }
    }

    #[test]
    fn accepts_http_and_https() {
        assert!(check_url("https://api.crossref.org/works/10.1/x").is_ok());
        assert!(check_url("HTTP://example.com/page").is_ok());
    }

    #[test]
    fn rejects_malformed_unicode_after_partial_http_schemes_without_panicking() {
        for url in ["https:/é", "http:/é"] {
            assert!(check_url(url).is_err(), "{url} should be rejected");
        }
    }

    #[test]
    fn accepts_mixed_case_https_with_unicode_host_and_path() {
        assert!(check_url("HtTpS://例え.テスト/章/é").is_ok());
    }
}
