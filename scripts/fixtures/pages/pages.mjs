// Pages as the web writes them, for the readers' tests (scripts/page-readers.test.mjs). read.json holds what each reads as.
const SAY = 'The release train leaves every Tuesday, and each team decides on Monday which changes are ready to board it. '
const LONG = Array.from({ length: 24 }, (_, i) => `${SAY}Part ${i + 1} explains one more step of the plan.`)
const paragraphs = (n, tag = 'p') => LONG.slice(0, n).map((words) => `<${tag}>${words}</${tag}>`).join('\n')
const page = (head, body, open = '<html lang="en">') => `<!DOCTYPE html>\n${open}\n<head>\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`
const ld = (value) => `<script type="application/ld+json">${JSON.stringify(value)}</script>`

export const PAGES = {
  'a blog post': page('<title>How we ship — Acme Blog</title><meta name="description" content="Shipping every week"><meta property="og:site_name" content="Acme Blog"><meta name="author" content="Jane Roe"><link rel="canonical" href="/posts/ship"><meta property="article:published_time" content="2026-03-04T10:00:00Z">', `<header><nav><a href="/">Home</a><a href="/about">About us</a></nav></header><main><article><h1>How we ship</h1>${paragraphs(6)}<h2>Next</h2>${paragraphs(2)}</article></main><footer><p>© Acme</p></footer>`),
  'navs inside navs': page('<title>Docs</title>', `<nav><a href="/docs">Docs</a><nav><ul><li><a href="/docs/start">Start</a></li></ul></nav><a href="/pricing">Pricing</a></nav><main><p>Outer words stay.</p>${paragraphs(3)}</main>`),
  'paragraphs never closed': page('<title>Old style</title>', `<h1>Notes</h1><p>First thing<p>Second thing<p>Third thing</p><ul><li>One<li>Two<li>Three</ul>${LONG.slice(0, 4).map((w) => '<p>' + w).join('\n')}`),
  'a comment with tags in it': page('<title>Comments</title><!-- <title>Not this</title> -->', `<!-- <p>hidden words</p> <article> --><p>Shown words</p><!----><p>More shown</p><!-- a > b --><!--[if IE]><p>for IE</p><![endif]-->${paragraphs(2)}`),
  'a comment never closed': page('<title>Open comment</title>', `<p>Before it</p>${paragraphs(2)}<!-- everything after <p>this too</p>`),
  'uppercase tags': '<HTML><HEAD><TITLE>LOUD PAGE</TITLE><META NAME="DESCRIPTION" CONTENT="Written in 1998"><STYLE>P{color:red}</STYLE></HEAD><BODY><NAV><A HREF="/ABOUT">About</A></NAV><H1>Loud</H1><P>Capital words</P><SCRIPT>var x="</p>"</SCRIPT><UL><LI>One</LI><LI>Two</LI></UL></BODY></HTML>',
  'tags in mixed case': '<Html><Head><Title>Mixed</Title></Head><Body><Article><P>Opened big, closed small</p><p>Opened small, closed big</P></arTicle><SCRIPT>1</script><Nav><a HREF=/docs>Docs</A></nav></Body></Html>',
  'attributes with > in quotes': page('<title>Arrows</title><meta name="description" content="a > b">', `<p title="x > y">Words after an arrow</p><a href="/product" title="a > b">Product</a><img alt="1 > 0"><p data-x='<p>'>Odd one</p>${paragraphs(2)}`),
  'script text that holds a closing tag': page('<title>Scripts</title><script>document.write("<p>no</p>")</script>', `<p>Before</p><script>var s = "</p><p>never shown</p>"; if (a < b && c > d) { t("</div>") }</script><p>After</p>${paragraphs(2)}<script src="/x.js"></script>`),
  'a script never closed': page('<title>Cut</title>', `<p>Kept words here</p>${paragraphs(1)}<script>var a = "<p>part of the code</p>"`),
  'lists and definitions': page('<title>Lists</title>', '<ol><li>Pour</li><li>Stir <b>well</b></li><li>Serve</li></ol><dl><dt>Whisk</dt><dd>A tool for eggs</dd></dl><ul><li>Outer<ul><li>Inner one</li><li>Inner two</li></ul></li></ul>'),
  'headings of every size': page('<title>Headings</title>', '<h1>One</h1><h2 class="a">Two</h2><h3>Three <small>3</small></h3><h4>Four</h4><h5>Five</h5><h6>Six</h6><p>Words below them</p><h1></h1><h2>x</h2>'),
  'a byline by rel': page('<title>Bylined</title>', `<article><h1>Bylined</h1><p>By <a class="x" rel="author" href="/u/7">Jane  Roe</a></p>${paragraphs(5)}</article>`),
  'a byline by rel among others': page('<title>Bylined</title>', `<a rel="nofollow" href="/x">Not me</a><a href="/y" rel='me author noopener'>Sam Poe</a>${paragraphs(5)}`),
  'a byline by rel without quotes': page('<title>Bylined</title>', `<a rel=author href=/y>Ann Loe</a>${paragraphs(5)}`),
  'a byline by its address': page('<title>Bylined | The Paper</title><meta property="og:site_name" content="The Paper">', `<a href="/authors/kim-doe/">Kim Doe</a>${paragraphs(5)}`),
  'an author page that is no byline': page('<title>T</title>', `<a href="/authors/">All of our many authors on one long page of names</a><a href="/people/lee">Lee .ai</a>${paragraphs(5)}`),
  'structured data': page(`<title>Data</title>${ld({ '@type': 'NewsArticle', headline: 'The headline', author: [{ name: 'Rae Moe' }], publisher: { name: 'Daily' }, datePublished: '2025-01-02' })}`, `<article>${paragraphs(5)}</article>`),
  'structured data as a graph': page(`<title>Graph</title>${ld({ '@graph': [{ '@type': 'WebSite', name: 'x' }, { '@type': 'BlogPosting', headline: 'Second one', author: 'Lou Voe' }] })}`, paragraphs(5)),
  'structured data that does not parse': page('<title>Broken data</title><script type="application/ld+json">{"@type": "Article", </script><script type=\'application/ld+json\' id="b">{"@type":"Article","headline":"The whole one"}</script>', paragraphs(5)),
  'a paywall in the data': page(`<title>Members</title>${ld({ '@type': 'NewsArticle', isAccessibleForFree: false })}`, paragraphs(5)),
  'a paywall as text in the data': page('<title>Members</title><script>window.x={"isAccessibleForFree": "False"}</script>', paragraphs(5)),
  'a paywall by class': page('<title>Members</title>', `${paragraphs(3)}<div class="box paywall big">Subscribe</div>`),
  'a paywall by tier': page('<title>Members</title><meta property="article:content_tier" content="locked">', paragraphs(5)),
  'a paywall by tier, the other way round': page("<title>Members</title><meta content='metered' data-x=\"1\" name='article:content_tier'>", paragraphs(5)),
  'a free tier': page('<title>Free</title><meta property="article:content_tier" content="free"><meta name="x" content="locked">', paragraphs(5)),
  'a paywall in words': page('<title>Members</title>', `<article>${paragraphs(3)}<p>Subscribe to continue reading</p></article>`),
  'a login page': page('<title>Sign in</title>', '<form action="/login"><label>Email</label><input type="email"><input name="p" type="password"><button>Sign in</button></form><p>Forgot it?</p>'),
  'a login page without quotes': page('<title>Sign in</title>', '<h1>Welcome back</h1><input name=p type=password><p>Use your work account.</p>'),
  'an article with a small sign-in form': page('<title>Long read</title>', `<article>${paragraphs(24)}</article><input type="password">`),
  'tables and fonts': `<html><head><title>Essay</title></head><body><table><tr><td><font size="2">${LONG.slice(0, 10).join('<br><br>')}</font></td></tr></table><blockquote>One quote</blockquote></body></html>`,
  'single breaks and headings in divs': page('<title>Divs</title>', `<div><h2>A  part</h2>${LONG.slice(0, 5).join('<br/>')}<br /><br>${LONG[6]}</div><div>${LONG[7]}<hr>${LONG[8]}</div>`),
  'several articles': page('<title>Feed</title>', `<article><p>Short one</p></article><article class="main">${paragraphs(5)}</article><article><p>Another short one</p></article>`),
  'an article in an article': page('<title>Nested</title>', `<article><p>Before the inner one.</p><article><p>Inner words here.</p></article>${paragraphs(4)}</article>`),
  'main without an article': page('<title>Main</title>', `<aside><p>Side words</p></aside><main><header><p>Head words</p></header>${paragraphs(4)}<aside><p>More</p></aside><form><p>Form words</p></form></main>`),
  'words and no tags': 'Just a page of words with no tags at all, 3 < 4 and 5 > 2 & so on.',
  'entities': page('<title>Fish &amp; Chips &#8212; caf&#xe9;</title><meta name="description" content="&ldquo;Best&rdquo; &nbsp; &unknown; &#0; &#x110000;">', '<p>1 &lt; 2 &amp;&amp; 3 &gt; 2 &hellip;</p><p>&copy; &#169; &#xA9;</p>'),
  'meta written every way': "<meta content='Second' name=description><meta property = \"og:title\" content = \"Spaced\"><meta name='author' content=Solo><meta name=\"og:description\" content=\"\"><meta charset=utf-8><title>\n  Lines\n  joined\n</title><p>Words here</p>",
  'links in a header': page('<title>Links</title>', '<header><a href="/features">Features</a><a href="https://other.example/docs">Docs</a><a href="mailto:x@example.com">Mail</a><a name="x">No address</a><a href="/how-it-works?a=1&amp;b=2#top"><span>How</span> it works</a></header>'),
  'links and no nav': page('<title>Links</title>', '<div><a href="/docs">Docs</a> <a href="/careers">Careers</a> <a href=/platform>Platform</a><a href="/open">Never closed</div>'),
  'names that begin alike': page('<title>Alike</title>', '<header><p>Head</p></header><pre>line one\n  line two</pre><picture>x</picture><p-card>card words</p-card><link rel="license" href="https://creativecommons.org/licenses/by/4.0/"><listing>x</listing><param name="a"><time datetime="2024-05-06T00:00">May</time><time class="b" datetime=\'2023-01-01\'>Jan</time>'),
  'a tag cut at the end': '<title>Cut</title><p>Whole words</p><p>Half a para</p><a href="/docs',
  'stray marks': '<title>Stray</title><p>a < b and <3 and <> done</p></p></div><p>1 <2> 3</p><<p>Twice</p>>',
  'svg and templates': page('<title>Pictures</title>', `<svg viewBox="0 0 1 1"><title>Not the title</title><text>no</text></svg><template><p>no</p></template><noscript><p>no</p></noscript><iframe src="/x"><p>no</p></iframe><p>Yes, words</p>${paragraphs(2)}`),
  'another alphabet': page('<title>Страница</title><meta name="description" content="Описание страницы">', '<h1>Заголовок</h1><p>İstanbul’da güzel bir gün</P><p>東京は今日も晴れです。</p><P>K is a Kelvin sign</p>'),
  'words said twice': page('<title>Twice</title>', '<p>Said twice.</p><p>Said twice.</p><li>Said twice.</li><p>Said once.</p>'),
}

export const ROBOTS = [
  '', 'User-agent: *\nDisallow: /', 'User-agent: *\nDisallow:\n', 'User-agent: *\nAllow: /\nDisallow: /private # notes', 'user-agent: GPTBot\nDisallow: /\n\nuser-agent: *\nDisallow: /*/edit$\nAllow: /a',
  'User-agent: *\r\nUser-agent: Slatebox/1.0\r\nDisallow: /docs/*.pdf$\r\nDisallow: /search?q=*\r\nAllow: /docs/', 'User-agent: slatebox\nDisallow: /a*b*c\nAllow: /a*b', 'User-agent: *\nDisallow: *\nAllow: /$', 'User-agent: *\nDisallow: /x**y$\nDisallow: /$z',
  'Disallow: /\nUser-agent: *\nDisallow: /[a]\nDisallow: /(b|c)+', 'User-agent: *\nDisallow: /ab*ab$\nDisallow: /aba$',
]
export const PATHS = ['/', '/a', '/abc', '/a1b2c', '/private', '/docs/x.pdf', '/docs/x.pdfs', '/search?q=1', '/x/edit', '/x/edit/', '/xy', '/x1y', '/[a]', '/$z', '/ab', '/aba', '/abab', '/about']

export const MARKDOWN = [
  '# Title\nSee [the docs](https://x.dev) and **bold** `code`.\n![pic](a.png)', '![a](b) [c](d) [e] (f) [](g) [[h](i)] ![](j)', '```js\nconst a = [1](2)\n```\n##   Two\n\n\n- item _x_\n```\nopen fence', '[a\nb](c\nd) ![x](y [z](w)', '[one](two', '![one', '[a]] (b) [c](d)e)', '######   Deep\n####### Too deep\n#tag',
]
export const CAPTIONS = [
  'WEBVTT\n\n1\n00:00.000 --> 00:01.000\n<v Ann>Hello there.</v>\n\n2\n00:01.000 --> 00:02.000\nHello there.\nGeneral {\\an8}Kenobi. <>', '1\r\n00:00:01,000 --> 00:00:02,000\r\nWords < and > marks {open\r\nNOTE this\r\nLast <i>one</i>',
]
