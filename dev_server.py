import http.server
import socketserver
import urllib.request
import re
import json
import time
import os
from concurrent.futures import ThreadPoolExecutor

PORT = 8000
CACHE_DURATION_SEC = 120  # Cache data for 2 minutes

COURTS = {
    1: "6F5C9D38B4086FEE8422372793453FE46896235055FDAD8DD392AFADCD2BB781",
    2: "A14A1C681EEF7C17D8E9E21187D034DB6896235055FDAD8DD392AFADCD2BB781",
    3: "AD1EC6744E2A778B385FB4A2652B79BC6896235055FDAD8DD392AFADCD2BB781",
    4: "3B96C78092149AE3D5C3E2AEC5F382286896235055FDAD8DD392AFADCD2BB781",
    5: "98A57390D81485EBF1F6688F92F149796896235055FDAD8DD392AFADCD2BB781",
    6: "BCBB58266C104E65392870F65B91BABD6896235055FDAD8DD392AFADCD2BB781"
}

# In-memory cache
cache = {
    "data": None,
    "timestamp": 0
}

def extract_json(html_content):
    start_match = re.search(r'bel\s*=\s*({)', html_content)
    if not start_match:
        return None
    start_idx = start_match.start(1)
    
    brace_count = 0
    in_string = False
    escape = False
    
    for i in range(start_idx, len(html_content)):
        char = html_content[i]
        if escape:
            escape = False
            continue
        if char == '\\':
            escape = True
            continue
        if char == '"':
            in_string = not in_string
            continue
        if not in_string:
            if char == '{':
                brace_count += 1
            elif char == '}':
                brace_count -= 1
                if brace_count == 0:
                    return html_content[start_idx:i+1]
    return None

def fetch_court_data(court_num, sp_hash):
    url = f"https://buchung.hsz.rwth-aachen.de/cgi/webpage.cgi?mode=belegung&sp={sp_hash}"
    try:
        req = urllib.request.Request(
            url, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            html = response.read().decode('utf-8', errors='ignore')
            json_str = extract_json(html)
            if json_str:
                data = json.loads(json_str)
                return {
                    "court": court_num,
                    "success": True,
                    "url": url,
                    "data": data
                }
            else:
                return {"court": court_num, "success": False, "error": "JSON not found"}
    except Exception as e:
        return {"court": court_num, "success": False, "error": str(e)}

def get_all_courts():
    global cache
    now = time.time()
    if cache["data"] and (now - cache["timestamp"] < CACHE_DURATION_SEC):
        print("Returning cached courts data")
        return cache["data"]

    print("Fetching live courts data from RWTH...")
    results = []
    with ThreadPoolExecutor(max_workers=6) as executor:
        futures = [executor.submit(fetch_court_data, num, sp) for num, sp in COURTS.items()]
        for f in futures:
            results.append(f.result())
            
    # Sort results by court number
    results.sort(key=lambda x: x["court"])
    
    cache["data"] = results
    cache["timestamp"] = now
    return results

class ProxyHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/api/courts':
            try:
                data = get_all_courts()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(data).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))
        else:
            # Serve static files normally
            super().do_GET()

# Ensure we serve files from the current folder
os.chdir(os.path.dirname(os.path.abspath(__file__)))

with socketserver.TCPServer(("", PORT), ProxyHandler) as httpd:
    print(f"Development server running at http://localhost:{PORT}")
    print(f"API endpoint is active at http://localhost:{PORT}/api/courts")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down dev server.")
