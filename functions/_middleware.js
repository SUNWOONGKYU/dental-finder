/**
 * Finder World 포털 엔진 v1 — 검색엔진·AI 검색봇 접속 수집 미들웨어 (Cloudflare Pages Functions)
 * 1호 덴탈 파인더(portal_key = 'dental-finder')에서 검증하고, 2호 이후 카테고리는
 * PORTAL_KEY 상수만 바꿔 그대로 복제한다.
 *
 * 하는 일
 *   HTML 페이지와 robots.txt·llms.txt·sitemap.xml 요청만 골라,
 *   User-Agent 로 봇을 분류해 Supabase(df_bot_visits)에 비동기로 한 줄 남긴다.
 *
 * 지키는 것
 *   - 응답을 늦추지 않는다: context.waitUntil() 로 응답을 보낸 뒤 기록한다.
 *   - 개인정보를 저장하지 않는다: IP·쿠키·전체 UA 를 저장하지 않고
 *     경로·페이지 유형·치과 ID·봇 이름·분류·국가코드·시각만 남긴다.
 *   - 기록 실패가 페이지 응답에 영향을 주지 않는다(모든 예외를 삼킨다).
 *
 * 스캐너 분리 (2026-12-05)
 *   /.env, /.git/config, /wp-login.php, /firebase-key.json 같은 취약점 스캔 경로는
 *   Chrome UA 로 들어와도 사람(human)으로 세지 않는다. 경로를 먼저 보고
 *   bot_class='scanner' · bot_name='scanner' 로 따로 모은다.
 *
 * 자동화 브라우저 분리 (2026-12-06)
 *   HeadlessChrome·Puppeteer·Playwright·Selenium 로 들어온 요청은 일반 Chrome 처럼
 *   보여도 사람이 아니다. bot_name='headless' · bot_class='other' 로 남긴다.
 *   (화면에서는 '의미 없음'으로 묶인다. 국가가 KR 이어도 마찬가지다.)
 *
 * 환경변수(Cloudflare Pages → Settings → Environment variables)
 *   SUPABASE_URL       (없으면 아래 기본값)
 *   SUPABASE_ANON_KEY  (없으면 아래 기본값 — 공개 전제 키, RLS 로 INSERT 만 허용)
 */

const DEFAULT_SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
// WAAT Supabase 의 anon 키. 공개 클라이언트 키이며, 이 테이블에는 INSERT 권한만 준다.
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";

const TABLE = "df_bot_visits";

// 카테고리(포털) 식별자 — 2호 여가 등은 이 값만 바꾼다.
const PORTAL_KEY = "dental-finder";

/* ── 봇 분류 ─────────────────────────────────────────────────────────────
   AI 목록을 먼저 본다. 그래야 Applebot-Extended 가 Applebot(검색)으로,
   Google-Extended 가 Googlebot(검색)으로 잘못 잡히지 않는다. */
const AI_BOTS = [
  ["OAI-SearchBot", /OAI-SearchBot/i],
  ["ChatGPT-User", /ChatGPT-User/i],
  ["GPTBot", /GPTBot/i],
  ["Claude-SearchBot", /Claude-SearchBot/i],
  ["Claude-User", /Claude-User/i],
  ["ClaudeBot", /ClaudeBot/i],
  ["Perplexity-User", /Perplexity-User/i],
  ["PerplexityBot", /PerplexityBot/i],
  ["Google-Extended", /Google-Extended/i],
  ["Applebot-Extended", /Applebot-Extended/i],
  ["meta-externalagent", /meta-externalagent/i],
  ["CCBot", /CCBot/i],
  ["Bytespider", /Bytespider/i],
  ["Amazonbot", /Amazonbot/i],
  ["cohere-ai", /cohere-ai/i],
  ["Ai2Bot", /Ai2Bot/i],
  ["DuckAssistBot", /DuckAssistBot/i],
  ["MistralAI-User", /MistralAI/i],
  ["YouBot", /YouBot/i],
];

const SEARCH_BOTS = [
  ["Googlebot", /Googlebot/i],
  ["Yeti", /Yeti/i],          // 네이버
  ["Bingbot", /bingbot/i],
  ["Daum", /Daumoa|Daum\//i],
  ["DuckDuckBot", /DuckDuckBot/i],
  ["Applebot", /Applebot/i],
  ["YandexBot", /YandexBot/i],
  ["Baiduspider", /Baiduspider/i],
  ["Slurp", /Slurp/i],
  ["msnbot", /msnbot/i],
  ["NaverBot", /NaverBot/i],
  ["SeznamBot", /SeznamBot/i],
];

/* 스캐너가 훑는, 이 사이트에 존재하지 않는 경로.
   UA 가 Chrome 이어도 사람으로 세지 않는다. */
const SCANNER_PATHS = [
  /^\/\.(env|git|svn|hg|aws|ssh|docker|vscode|idea|DS_Store|htaccess|htpasswd|npmrc|bash_history|profile)/i,
  /^\/wp-/i,
  /^\/wordpress/i,
  /^\/xmlrpc\.php/i,
  /^\/php/i,
  /^\/pma/i,
  /^\/myadmin/i,
  /^\/phpmyadmin/i,
  /^\/firebase/i,
  /^\/config(\.|\/|$)/i,
  /^\/admin/i,
  /^\/administrator/i,
  /^\/cgi-bin/i,
  /^\/vendor\//i,
  /^\/backup/i,
  /^\/db(\.|\/|$)/i,
  /^\/sql(\.|\/|$)/i,
  /^\/dump/i,
  /^\/actuator/i,
  /^\/hudson/i,
  /^\/jenkins/i,
  /^\/boaform/i,
  /^\/owa\//i,
  /^\/autodiscover/i,
  /^\/solr\//i,
  /^\/console/i,
  /^\/manager\//i,
  /^\/telescope/i,
  /^\/server-status/i,
  /^\/\.well-known\/security\.txt$/i,
  /\.php$/i,
  /\.(asp|aspx|jsp|cgi|env|bak|old|save|sql|gz|zip|tar|log)$/i,
  /^\/_next\//i,
  /^\/_/i,                      // 사이트에 없는 _로 시작하는 경로(_environment, _profiler …)
  /phpinfo/i,
  /(key|credential|service-account|gcp)[-_a-z0-9]*\.json$/i,
  /^\/storage\//i,
  /^\/%[0-9a-f]{2}/i,          // %2e·%2f 로 숨긴 경로
  /^\/api\/v\d+/i,
];

function isScannerPath(path) {
  return SCANNER_PATHS.some((re) => re.test(path));
}

function classifyBot(ua) {
  if (!ua) return { bot_name: "unknown", bot_class: "other" };
  for (const [name, re] of AI_BOTS) if (re.test(ua)) return { bot_name: name, bot_class: "ai_bot" };
  for (const [name, re] of SEARCH_BOTS) if (re.test(ua)) return { bot_name: name, bot_class: "search_engine" };
  // 자동화 브라우저(헤드리스) — 일반 Chrome UA 로 위장해도 사람으로 세지 않는다 (2026-12-06)
  if (/HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium|Lighthouse/i.test(ua)) {
    return { bot_name: "headless", bot_class: "other" };
  }
  // 일반 브라우저
  if (/Mozilla\/5\.0/i.test(ua) && /(Chrome|Safari|Firefox|Edg|Whale|SamsungBrowser|OPR)\//i.test(ua)) {
    return { bot_name: "browser", bot_class: "human" };
  }
  // 그 밖의 클라이언트(모니터링·스크립트 등) — UA 를 저장하지 않고 앞 단어만 이름으로 쓴다
  const token = ua.split(/[\s/;]/)[0].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 24) || "unknown";
  return { bot_name: token, bot_class: "other" };
}

/* ── 경로 → 페이지 유형 ──────────────────────────────────────────────────
   page_type: home | clinics | clinic | area | condition | station |
              treatment | qna | method | about | correct | guide |
              briefing | legal | contact | system | other
   clinic_id: /clinic/{id}/ 에서 추출 (치과별 집계용) */
function classifyPage(path) {
  if (path === "/" || path === "/index.html") return ["home", null];

  const m = path.match(/^\/clinic\/([^/]+)\/?$/);
  if (m) return ["clinic", decodeURIComponent(m[1]).slice(0, 40)];

  const seg = path.split("/").filter(Boolean);
  if (seg[0] === "area") {
    if (seg.length === 1) return ["area", null];
    if (seg.length === 2) return ["area", null];
    return ["condition", null];
  }
  if (seg[0] === "station") return ["station", null];
  if (seg[0] === "treatments") return ["treatment", null];
  if (seg[0] === "qna") return ["qna", null];
  if (seg[0] === "clinics") return ["clinics", null];
  if (seg[0] === "method") return ["method", null];
  if (seg[0] === "terms" || seg[0] === "privacy") return ["legal", null];
  if (seg[0] === "contact") return ["contact", null];
  if (seg[0] === "about") return ["about", null];
  if (seg[0] === "correct") return ["correct", null];
  if (seg[0] === "briefings") return ["briefing", null];
  if (seg[0] === "compare") return ["compare", null];
  if (seg[0] === "search-index") return ["search-index", null];
  if (seg[0] === "guide" || seg[0] === "community") return ["guide", null];
  if (path === "/robots.txt" || path === "/llms.txt" || path === "/sitemap.xml") return ["system", null];
  if (/\.(html|txt|xml)$/i.test(path)) return ["system", null];
  return ["other", null];
}

// 기록하지 않는 요청: 정적 자원, 운영 화면, API
const SKIP = [
  /^\/assets\//,
  /^\/bot-stats(\/|$)/,
  /^\/briefings\/admin(\/|$)/,
  /^\/api(\/|$)/,
  /^\/favicon\.ico$/,
  /\.(css|js|mjs|json|png|jpe?g|gif|svg|ico|woff2?|ttf|webp|avif|map)$/i,
];

/* 기록은 두 길 중 하나로만 한다 (2026-12-05 검증 S3).
   1) 서비스 키가 Cloudflare 환경변수에 있으면 그 키로 직접 INSERT (권장 — anon 은 INSERT 불가)
   2) 없으면 값 검증이 붙은 RPC(portal_log_visit)로만 기록. anon 은 테이블에 직접 쓸 수 없다. */
async function save(row, env) {
  const base = ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const svc = env && env.SUPABASE_SERVICE_ROLE_KEY;
  const key = svc || (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;
  const url = svc ? base + "/rest/v1/" + TABLE : base + "/rest/v1/rpc/portal_log_visit";
  const body = svc
    ? row
    : {
        p_portal_key: row.portal_key, p_path: row.path, p_page_type: row.page_type,
        p_clinic_id: row.clinic_id, p_bot_name: row.bot_name, p_bot_class: row.bot_class,
        p_country: row.country,
      };
  await fetch(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(body),
  });
}

export const onRequest = async (context) => {
  const { request, next, waitUntil, env } = context;

  // next() 전에 요청 정보를 먼저 읽어 둔다(응답 처리 뒤 헤더가 달라지는 경우를 피한다).
  const method = request.method;
  const rawPath = new URL(request.url).pathname;
  const userAgent = request.headers.get("User-Agent") || "";

  const response = await next();

  try {
    if (method === "GET" || method === "HEAD") {
      const path = rawPath;
      if (!SKIP.some((re) => re.test(path))) {
        const [page_type, clinic_id] = classifyPage(path);
        // 스캐너로 보는 두 경우만: (1) 존재하지 않는 취약점 경로 (2) 실제 404 응답.
        // 예전에는 page_type='other' 이기만 하면 스캐너로 세서 /compare/·/search-index/ 방문이
        // 스캐너로 잘못 집계됐다(2026-12-05 검증 F2).
        const notFound = response && response.status === 404;
        const bot = isScannerPath(path) || (page_type === "other" && notFound)
          ? { bot_name: "scanner", bot_class: "scanner" }
          : classifyBot(userAgent);
        const cf = request.cf || {};
        const row = {
          portal_key: PORTAL_KEY,
          path: path.slice(0, 300),
          page_type,
          clinic_id,
          bot_name: bot.bot_name,
          bot_class: bot.bot_class,
          country: cf.country || null,
        };
        waitUntil(save(row, env).catch(() => {}));
      }
    }
  } catch (_) {
    /* 기록 실패는 응답에 영향을 주지 않는다 */
  }

  return response;
};
