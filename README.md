<style>
  body, .markdown-body, .vscode-body {
    direction: rtl;
    text-align: right;
  }
  h1, h2, h3, p, li, ul, ol {
    direction: rtl;
    text-align: right;
  }
  pre, code, .mermaid {
    direction: ltr;
    text-align: left;
    unicode-bidi: isolate;
  }
  a.video-link {
    font-weight: 700;
    text-decoration: underline;
    color: #0b57d0;
    font-size: 1.15em;
  }
</style>

<div dir="rtl" lang="he" align="right">

<h1 dir="rtl" align="right">Queue Projects</h1>

<p dir="rtl" align="right">מערכת לניהול 100 פרויקטי התחדשות עירונית, עם REST API, שרת MCP, RAG, ממשק ניהול React ואתר לסוכן קולי.</p>

<h2 dir="rtl" align="right">דרישות למחשב נקי</h2>

<ul dir="rtl" align="right">
  <li><a href="https://nodejs.org/">Node.js</a> 20 ומעלה, כולל npm</li>
  <li><a href="https://www.docker.com/products/docker-desktop/">Docker Desktop</a></li>
  <li>דפדפן עם גישה למיקרופון, אם רוצים לדבר עם הסוכן הקולי</li>
</ul>

<h2 dir="rtl" align="right">התקנה והרצה</h2>

<p dir="rtl" align="right">כל הפקודות רצות מתוך תיקיית <code>queue_projects</code>, אלא אם צוין אחרת.</p>

<h3 dir="rtl" align="right">1. קובץ סביבה</h3>

<p dir="rtl" align="right">Windows PowerShell:</p>

<pre dir="ltr" align="left"><code>Copy-Item .env.example .env</code></pre>

<p dir="rtl" align="right">macOS / Linux:</p>

<pre dir="ltr" align="left"><code>cp .env.example .env</code></pre>

<p dir="rtl" align="right">אחר כך לפתוח את <code>.env</code> ולמלא:</p>

<ul dir="rtl" align="right">
  <li><code>POSTGRES_USER</code> — שם המשתמש של PostgreSQL</li>
  <li><code>POSTGRES_PASSWORD</code> — הסיסמה של PostgreSQL</li>
  <li><code>DATABASE_URL</code> — מחרוזת החיבור למסד, כולל שם המשתמש והסיסמה</li>
  <li><code>OPENROUTER_API_KEY</code> — מודל השפה של הסוכן</li>
  <li><code>ELEVENLABS_API_KEY</code> — תמלול והקראה</li>
</ul>

<p dir="rtl" align="right">בלי מפתח OpenRouter הסוכן נופל למסלול כללים מקומי שעדיין קורא לכלי MCP. בלי מפתח ElevenLabs אפשר לכתוב שאלות, בלי דיבור.</p>

<h3 dir="rtl" align="right">2. מסד הנתונים</h3>

<pre dir="ltr" align="left"><code>docker compose up -d db</code></pre>

<p dir="rtl" align="right">פרטי ההתחברות להרמת PostgreSQL:</p>

<ul dir="rtl" align="right">
  <li>שם משתמש: <code>queue</code></li>
  <li>סיסמה: <code>queue</code></li>
  <li>שם מסד: <code>queue_projects</code></li>
  <li>פורט: <code>5434</code></li>
</ul>

<p dir="rtl" align="right">יש למלא את אותם ערכים ב-<code>.env</code> אחרי ההעתקה מ-<code>.env.example</code>.</p>

<h3 dir="rtl" align="right">3. התקנת חבילות</h3>

<pre dir="ltr" align="left"><code>npm --prefix server install
npm --prefix apps/admin install
npm --prefix apps/voice install</code></pre>

<h3 dir="rtl" align="right">4. טעינת הנתונים</h3>

<pre dir="ltr" align="left"><code>npm run seed</code></pre>

<p dir="rtl" align="right">הפקודה טוענת מחדש את <code>data/projects_1.json</code> ל-PostgreSQL ובונה את אינדקס ה-RAG ב-pgvector. אפשר להריץ אותה שוב כדי לחזור למצב ההתחלתי.</p>

<p dir="rtl" align="right">אפשר גם:</p>

<pre dir="ltr" align="left"><code>npm --prefix server run seed</code></pre>

<h3 dir="rtl" align="right">5. הרצה</h3>

<p dir="rtl" align="right">בשלושה טרמינלים נפרדים:</p>

<pre dir="ltr" align="left"><code>npm run server</code></pre>
<pre dir="ltr" align="left"><code>npm run admin</code></pre>
<pre dir="ltr" align="left"><code>npm run voice</code></pre>

<p dir="rtl" align="right">כתובות:</p>

<ul dir="rtl" align="right">
  <li>בדיקת שרת: <span dir="ltr">http://localhost:3002/api/health</span></li>
  <li>ממשק ניהול: <span dir="ltr">http://localhost:5173</span></li>
  <li>סוכן קולי: <span dir="ltr">http://localhost:5174</span></li>
  <li>MCP HTTP: <span dir="ltr">http://localhost:3002/mcp</span> עם הכותרת <code>Authorization: Bearer dev-mcp-key</code></li>
</ul>

<p dir="rtl" align="right">MCP Inspector:</p>

<pre dir="ltr" align="left"><code>npm run mcp:inspect</code></pre>

<p dir="rtl" align="right">או חיבור ל-HTTP:</p>

<pre dir="ltr" align="left"><code>npx @modelcontextprotocol/inspector --server-url http://localhost:3002/mcp --transport http --header "Authorization: Bearer dev-mcp-key"</code></pre>

<h2 dir="rtl" align="right">מנהל לבדיקה</h2>

<p dir="rtl" align="right">הנתונים בדויים ומיועדים לבדיקה מקומית בלבד.</p>

<ul dir="rtl" align="right">
  <li>טלפון: <code>050-0000001</code></li>
  <li>קוד: <code>123456</code></li>
</ul>

<p dir="rtl" align="right">הקוד נשמר במסד כ-hash בלבד. בממשק הניהול אפשר גם להיכנס כמשתמש רגיל בלי טלפון וקוד: רואים הכול, בלי הרשאת כתיבה.</p>

<p dir="rtl" align="right">בסוכן הקולי עדכון שלב דורש טלפון וקוד מוקלד. הקוד לא נאמר בקול.</p>

<h2 dir="rtl" align="right">ארכיטקטורה</h2>

</div>

```mermaid
flowchart LR
  adminApp[AdminReact]
  voiceApp[VoiceReact]
  apiServer[NodeServer]
  mcpServer[MCP]
  postgresDb[(PostgreSQL_pgvector)]
  openRouter[OpenRouter]
  elevenLabs[ElevenLabs]

  adminApp --> apiServer
  voiceApp --> apiServer
  apiServer --> mcpServer
  apiServer --> postgresDb
  mcpServer --> postgresDb
  apiServer --> openRouter
  apiServer --> elevenLabs
```

<div dir="rtl" lang="he" align="right">

<ul dir="rtl" align="right">
  <li><code>apps/admin</code> — מפת React, סינון, עדכון שלב ודוחות</li>
  <li><code>apps/voice</code> — שיחה מהדפדפן</li>
  <li><code>server</code> — Node.js אחד: REST, MCP ב-<code>/mcp</code>, הרשאות, לוגיקת פרויקטים ו-RAG</li>
  <li>PostgreSQL + pgvector — נתוני הפרויקטים, היסטוריית שלבים, דוחות וחיפוש סמנטי</li>
</ul>

<p dir="rtl" align="right">ה-API וה-MCP קוראים לאותן פונקציות. מספרים ושלבים מגיעים מהמסד. הרשאה נבדקת בשרת.</p>

<h2 dir="rtl" align="right">מתי הסוכן משתמש ב-RAG ומתי בשאילתה</h2>

<p dir="rtl" align="right">הסוכן בוחר לפי סוג השאלה:</p>

<ul dir="rtl" align="right">
  <li><strong>שאילתה במסד</strong> — כשהתשובה נמצאת בשדה מסודר: עיר, שלב, שם, ספירה, דוח או עדכון. הכלים הם <code>find_projects</code>, <code>get_project</code>, <code>create_report</code> ו-<code>update_project_stage</code>. דוגמה: <code>אילו פרויקטים יש בירושלים?</code></li>
  <li><strong>RAG</strong> — כשהתשובה נמצאת בטקסט הפתוח של הפרויקט: בעלי תפקידים, אירועי ציר זמן והערות. קודם מוצאים את מזהה הפרויקט בשאילתה, ואז <code>search_project_info</code> מחפש בקטעים. דוגמה: <code>מה אושר בקצנלסון בנתניה?</code></li>
</ul>

<p dir="rtl" align="right">RAG לא משמש לספירה או לסינון לפי עיר. תשובת RAG כוללת את מזהה הפרויקט ואת כתובת המקור. אם אין מידע בנתונים, הסוכן אומר שאין לו מידע.</p>

<h2 dir="rtl" align="right">ערכי ביקורת אחרי seed</h2>

<ul dir="rtl" align="right">
  <li>100 פרויקטים, 25 בכל שלב</li>
  <li>ירושלים: 18</li>
  <li>חיפה: 7</li>
  <li>דירות מתוכננות: 55,533, וב-7 פרויקטים חסר נתון</li>
</ul>

<h2 dir="rtl" align="right">הרצת בדיקות המטלה</h2>

<p dir="rtl" align="right">אם רוצים לבדוק שהמערכת עומדת בדרישות המטלה, מריצים את סקריפטי הבדיקה אחרי שהשרת כבר רץ. הבדיקות קוראות ל-<span dir="ltr">http://localhost:3002</span>.</p>

<p dir="rtl" align="right">לפני ההרצה:</p>

<ol dir="rtl" align="right">
  <li>להרים את המסד, לטעון את הנתונים עם <code>npm run seed</code>, ולהפעיל את השרת עם <code>npm run server</code>.</li>
  <li>לוודא ש-<span dir="ltr">http://localhost:3002/api/health</span> מחזיר תשובה.</li>
  <li>להריץ את הפקודות מתוך תיקיית <code>queue_projects</code>.</li>
</ol>

<h3 dir="rtl" align="right">בדיקת ערכי ביקורת ו-MCP</h3>

<p dir="rtl" align="right">הסקריפט בודק שקריאה ל-MCP בלי כותרת נדחית ב-401, ואז מתחבר עם <code>Authorization: Bearer dev-mcp-key</code>. הוא מאמת את ערכי הביקורת מול כלי MCP, ואחר כך שואל את הסוכן הקולי את אותן שאלות.</p>

<pre dir="ltr" align="left"><code>npm run test:audit</code></pre>

<p dir="rtl" align="right">אפשר גם:</p>

<pre dir="ltr" align="left"><code>node server/tests_scripts/run-audit-tests.js</code></pre>

<p dir="rtl" align="right">בסיום אמור להופיע <code>"passed": 19</code> ו-<code>"total": 19</code>.</p>

<h3 dir="rtl" align="right">בדיקת 13 תרחישי הסוכן הקולי</h3>

<p dir="rtl" align="right">הסקריפט מריץ את 13 תרחישי השיחה: רשימות, RAG, דוח, עדכון שלב אחרי טלפון וקוד, נעילה אחרי שלושה קודים שגויים, ועדכון עם שלב ישן שמחזיר 409.</p>

<pre dir="ltr" align="left"><code>npm run test:voice</code></pre>

<p dir="rtl" align="right">אפשר גם:</p>

<pre dir="ltr" align="left"><code>node server/tests_scripts/run-voice-scenarios.js</code></pre>

<p dir="rtl" align="right">בסיום אמור להופיע <code>"passed": 13</code> ו-<code>"total": 13</code>.</p>

<h3 dir="rtl" align="right">שתי הבדיקות ברצף</h3>

<pre dir="ltr" align="left"><code>npm test</code></pre>

<p dir="rtl" align="right">בדיקת התרחישים מעדכנת שלבים ומאפסת נעילת מנהל. אם בדיקה נכשלת באמצע, כדאי להריץ שוב <code>npm run seed</code> לפני ניסיון נוסף.</p>

<h2 dir="rtl" align="right">סרטון הדגמה</h2>

<p dir="rtl" align="right"><a class="video-link" href="docs/voice-map-demo.mp4"><strong>לחצו כאן לפתיחת סרטון ההדגמה</strong></a></p>
<p dir="rtl" align="right"><a class="video-link" href="docs/voice-map-demo.mp4"><strong>docs/voice-map-demo.mp4</strong></a></p>

<video controls width="100%" src="docs/voice-map-demo.mp4"></video>

</div>
