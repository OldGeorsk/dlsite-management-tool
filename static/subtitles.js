const Subtitles = (() => {
  const languages = /^(?:(ja|jp|jpn|日本語|日文|日语)|(zh(?:[-_](?:cn|tw|hans|hant))?|chs|cht|中文|简体|繁体|简中|繁中))$/i;
  const language = name => languages.exec(name)?.[1] ? "ja" : languages.test(name) ? "zh" : "";
  const subtitleDir = /^(subtitles?|subs?|lyrics?|字幕|字幕文件|字幕ファイル|lrc|srt|vtt)$/i;
  const kana = /[\u3041-\u3096\u30a1-\u30fa]/;
  const chinese = /[这说们吗么还让听对为爱没过个觉样现话请该别从经给应开关发欢你她它吧呢吗嗎這們說讓歡謝]/;

  function describe(path) {
    const parts = path.split("/");
    const name = parts.pop();
    const stem = name.replace(/\.[^.]+$/, "");
    const suffix = stem.match(/[._ -](zh[-_](?:cn|tw|hans|hant)|[^ ._-]+)$/i)?.[1] || "";
    const lang = language(suffix) || parts.map(language).filter(Boolean).pop() || "";
    const dirs = parts.filter(p => !language(p) && !subtitleDir.test(p));
    return {path, lang, stem: language(suffix) ? stem.slice(0, -suffix.length - 1) : stem,
      dir: parts.join("/"), version: dirs.join("/"), tagged: dirs.length < parts.length};
  }

  function candidates(track, files, tracks = [track]) {
    const audio = describe(track);
    const matches = files.map(describe).filter(s => s.stem.toLowerCase() === audio.stem.toLowerCase());
    const local = matches.filter(s => s.dir === audio.dir);
    if (local.length) return local;
    const scoped = matches.filter(s => s.tagged && s.version === audio.version);
    if (scoped.length) return scoped;
    const unique = tracks.filter(t => describe(t).stem.toLowerCase() === audio.stem.toLowerCase()).length === 1;
    return unique ? matches.filter(s => s.tagged && !s.version) : [];
  }

  function seconds(stamp) {
    return stamp.replace(",", ".").split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  }

  function parse(path, raw) {
    const text = raw.replace(/\r\n?/g, "\n").trim();
    const rows = [];
    if (/\.lrc$/i.test(path)) {
      const offset = Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
      for (const line of text.split("\n")) {
        const stamps = line.match(/^(?:\[\d+:[0-5]\d(?:[.:]\d{1,3})?\])+/)?.[0];
        if (!stamps) continue;
        const content = line.slice(stamps.length).trim();
        for (const [, min, sec, frac] of stamps.matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) {
          const start = Math.max(0, min * 60 + Number(sec) + Number("0." + (frac || 0)) - offset);
          if (content) rows.push({start, text: content});
        }
      }
    } else {
      for (const block of text.split(/\n[ \t]*\n+/)) {
        const lines = block.split("\n");
        if (/^(NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
        const timing = lines.findIndex(line => line.includes("-->"));
        if (timing < 0 || timing > 1) continue;
        const match = lines[timing].trim().match(/^((?:\d+:)?\d+:[0-5]\d(?:[.,]\d+)?)\s*-->\s*((?:\d+:)?\d+:[0-5]\d(?:[.,]\d+)?)(?:\s|$)/);
        if (!match) continue;
        const start = seconds(match[1]), end = seconds(match[2]);
        const content = lines.slice(timing + 1).join("\n").replace(/<\/?(?:[ibu]|c(?:\.[^>]*)?|v(?: [^>]*)?)>/gi, "").trim();
        if (end > start && content) rows.push({start, end, text: content});
      }
    }
    if (!rows.length) throw Error("invalid");
    rows.sort((a,b) => a.start - b.start);
    // Bilingual LRC often repeats a timestamp for the translation.
    if (/\.lrc$/i.test(path)) {
      for (let i = rows.length - 1; i > 0; i--) {
        if (rows[i].start === rows[i-1].start) {
          rows[i-1].text += "\n" + rows[i].text;
          rows.splice(i, 1);
        }
      }
    }
    for (let i = rows.length - 1; i >= 0; i--) {
      const next = rows[i + 1];
      // The media element may revise its initial MP3 duration while playing.
      if (rows[i].end == null) {
        rows[i].inferredEnd = true;
        rows[i].end = next?.start ?? Infinity;
      }
    }
    return rows;
  }

  function mismatch(rows, duration) {
    const limit = duration + 5;
    const late = rows.filter(r => r.start > limit || (!r.inferredEnd && r.end > limit));
    return late.length === rows.length || (late.length >= 3 && late.length >= rows.length * .1);
  }

  function single(rows) {
    const split = [];
    for (const row of rows) {
      const lines = row.text.split("\n");
      const ja = lines.filter(s => kana.test(s));
      const zh = lines.filter(s => !kana.test(s) && chinese.test(s));
      if (lines.length !== 2 || ja.length !== 1 || zh.length !== 1) return rows;
      split.push({...row, ja: ja[0], zh: zh[0]});
    }
    return split;
  }

  function pair(ja, zh) {
    const result = [];
    let i = 0, j = 0, hits = 0;
    while (i < ja.length || j < zh.length) {
      const a = ja[i], b = zh[j];
      if (a && b && Math.abs(a.start - b.start) <= .300001) {
        // Ambiguous neighboring starts must not shift the rest of the file.
        if (Math.abs(ja[i+1]?.start - b.start) <= .300001 ||
            Math.abs(zh[j+1]?.start - a.start) <= .300001) return null;
        result.push({start: a.start, end: a.end, ja: a.text, zh: b.text});
        i++; j++; hits++;
      } else if (!b || (a && a.start < b.start)) {
        result.push({...a, ja: a.text}); i++;
      } else {
        result.push({...b, zh: b.text}); j++;
      }
    }
    return hits >= .95 * Math.max(ja.length, zh.length) ? result : null;
  }
  return {parse, mismatch, single, pair, candidates, describe};
})();
