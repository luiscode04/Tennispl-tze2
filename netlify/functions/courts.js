const COURTS = {
  1: "6F5C9D38B4086FEE8422372793453FE46896235055FDAD8DD392AFADCD2BB781",
  2: "A14A1C681EEF7C17D8E9E21187D034DB6896235055FDAD8DD392AFADCD2BB781",
  3: "AD1EC6744E2A778B385FB4A2652B79BC6896235055FDAD8DD392AFADCD2BB781",
  4: "3B96C78092149AE3D5C3E2AEC5F382286896235055FDAD8DD392AFADCD2BB781",
  5: "98A57390D81485EBF1F6688F92F149796896235055FDAD8DD392AFADCD2BB781",
  6: "BCBB58266C104E65392870F65B91BABD6896235055FDAD8DD392AFADCD2BB781"
};

function extractJson(html) {
  const match = html.match(/bel\s*=\s*({)/);
  if (!match) return null;
  const startIdx = match.index + match[0].indexOf('{');
  
  let braceCount = 0;
  let inString = false;
  let escape = false;
  
  for (let i = startIdx; i < html.length; i++) {
    const char = html[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === '{') {
        braceCount++;
      } else if (char === '}') {
        braceCount--;
        if (braceCount === 0) {
          return html.substring(startIdx, i + 1);
        }
      }
    }
  }
  return null;
}

async function fetchCourtData(courtNum, spHash) {
  const url = `https://buchung.hsz.rwth-aachen.de/cgi/webpage.cgi?mode=belegung&sp=${spHash}`;
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(10000)
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    const html = await response.text();
    const jsonStr = extractJson(html);
    
    if (jsonStr) {
      const data = JSON.parse(jsonStr);
      return {
        court: courtNum,
        success: true,
        url: url,
        data: data
      };
    } else {
      return { court: courtNum, success: false, error: "JSON data block not found in source HTML" };
    }
  } catch (e) {
    return { court: courtNum, success: false, error: e.message };
  }
}

exports.handler = async function(event, context) {
  try {
    const promises = Object.entries(COURTS).map(([num, hash]) => 
      fetchCourtData(parseInt(num), hash)
    );
    const results = await Promise.all(promises);
    
    results.sort((a, b) => a.court - b.court);
    
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=120, stale-while-revalidate=10'
      },
      body: JSON.stringify(results)
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ error: error.message })
    };
  }
};
