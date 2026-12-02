import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { legacyTarget } from "../frontend/src/legacyRoutes.js";

const usage = "用法：node export-hexo-posts.mjs [--bundle] <Hexo 目录> <博客公开 URL> [文章文件名 ...]";
const contentApi = 'content.halo.run/v1alpha1';

function identifier(prefix, value) {
  return `${prefix}-${createHash('sha256').update(value).digest('hex').slice(0, 16)}`;
}

function webBase(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.search || url.hash || url.username || url.password) {
    throw new Error("博客公开 URL 应为不带查询参数的 HTTP 或 HTTPS 地址");
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

function mediaUrl(value, permalink, link = false) {
  if (typeof value !== 'string' || !value) return '';
  if (link && value.startsWith('#')) return value;
  if (!link && /^data:image\//i.test(value)) return value;
  try {
    const url = new URL(value, permalink);
    const protocols = link ? ['http:', 'https:', 'mailto:', 'tel:'] : ['http:', 'https:'];
    return protocols.includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function referencePath(path) {
  return decodeURIComponent(path).replace(/\/index\.html$/, '').replace(/\/$/, '');
}

function describePost(post, base) {
  const url = new URL(post.permalink);
  const relative = url.pathname.slice(base.pathname.length);
  const target = legacyTarget(referencePath('/' + relative));
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || target?.kind !== 'blogPost') {
    throw new Error(`文章地址与参考站的日期链接格式不匹配：${post.permalink}`);
  }
  const path = `/${target.date.join('/')}/${encodeURIComponent(target.id)}`;
  return { post, slug: target.id, date: target.date.join('-'), path };
}

function articleLink(value, references, origin) {
  if (!/^https?:\/\//i.test(value)) return value;
  const url = new URL(value);
  if (url.origin !== origin) return value;
  try {
    const path = references.get(referencePath(url.pathname));
    return path ? path + url.search + url.hash : value;
  } catch {
    return value;
  }
}

function prepareHtml({ parseFragment, serialize }, html, permalink, references, origin) {
  const fragment = parseFragment(html);
  const urlAttributes = new Set(['href', 'src', 'poster']);
  function visit(parent) {
    if (!parent.childNodes) return;
    parent.childNodes = parent.childNodes.filter(node => node.tagName !== 'script');
    for (const node of parent.childNodes) {
      if (node.attrs) {
        const lazy = node.tagName === 'img' && node.attrs.find(attr => attr.name === 'data-lazy-src');
        if (lazy?.value) {
          node.attrs = node.attrs.filter(attr => !['src', 'data-lazy-src'].includes(attr.name));
          node.attrs.push({ name: 'src', value: lazy.value });
        }
        node.attrs = node.attrs.filter(attr => {
          if (attr.name.startsWith('on') || attr.name === 'srcdoc') return false;
          if (!urlAttributes.has(attr.name)) return true;
          const link = attr.name === 'href';
          attr.value = mediaUrl(attr.value, permalink, link);
          if (link) attr.value = articleLink(attr.value, references, origin);
          return Boolean(attr.value);
        });
      }
      visit(node.content || node);
    }
  }
  visit(fragment);
  return serialize(fragment);
}

function addTerm(term, kind, records, categoryModel) {
  const category = kind === 'Category';
  const parent = category && term.parent
    ? addTerm(categoryModel.findById(term.parent), kind, records, categoryModel)
    : undefined;
  const name = identifier(category ? 'hexo-category' : 'hexo-tag', JSON.stringify([parent, term.name]));
  if (!records.has(name)) {
    const slug = term.slug.replaceAll('/', '-');
    records.set(name, {
      apiVersion: contentApi, kind, metadata: { name },
      spec: { displayName: term.name, slug, ...(category ? { priority: 0, parent } : {}) },
    });
  }
  return name;
}

function checkUniqueSlugs(records, kind) {
  const seen = new Set();
  for (const slug of records) {
    const key = slug.toLowerCase();
    if (seen.has(key)) throw new Error(`${kind}别名重复：${slug}`);
    seen.add(key);
  }
}

function toDraft({ post, slug, date, path }, frontMatter, html, taxonomy) {
  const name = identifier('hexo', post.source);
  const annotations = { 'lightblog.run/hexo-legacy-date': date };
  if (frontMatter.updated && post.updated?.isValid()) {
    annotations['lightblog.run/blog-updated-date'] = post.updated.format('YYYY-MM-DD');
  }
  if (post.top_img === false) {
    annotations['lightblog.run/blog-header'] = 'hide';
  } else if (typeof post.top_img === 'string') {
    const image = mediaUrl(post.top_img, post.permalink);
    if (image) annotations['lightblog.run/blog-header-image'] = image;
  }
  const description = typeof post.description === 'string' ? post.description.trim() : '';
  const sticky = Number(post.sticky) || 0;
  if (!Number.isInteger(sticky) || sticky < -2147483648 || sticky > 2147483647) {
    throw new Error(`置顶权重超出 Halo 支持的整数范围：${post.source}`);
  }
  return {
    source: post.source,
    referenceUrl: post.permalink,
    legacyPath: path,
    categoryNames: post.categories.map(category => category.name),
    tagNames: post.tags.map(tag => tag.name),
    draft: {
      post: {
        apiVersion: contentApi, kind: 'Post',
        metadata: { name, annotations },
        spec: {
          title: post.title, slug, cover: mediaUrl(post.cover, post.permalink),
          publish: false, publishTime: post.date.toISOString(), deleted: false, visible: 'PUBLIC',
          allowComment: post.comments !== false, pinned: sticky > 0, priority: sticky,
          categories: taxonomy ? post.categories.map(category => addTerm(category, 'Category', taxonomy.categories, taxonomy.categoryModel)) : [],
          tags: taxonomy ? post.tags.map(tag => addTerm(tag, 'Tag', taxonomy.tags)) : [],
          htmlMetas: [], excerpt: { autoGenerate: !description, raw: description },
        },
      },
      content: { raw: html, content: html, rawType: 'HTML_SOURCE' },
    },
  };
}

async function copyIfPresent(from, to) {
  try {
    await cp(from, to, { recursive: true, preserveTimestamps: true });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function exportPosts(directory, publishedUrl, selectedFiles, bundle) {
  const checkout = await realpath(resolve(directory));
  const base = webBase(publishedUrl);
  const loadFromCheckout = createRequire(join(checkout, 'package.json'));
  const Hexo = loadFromCheckout('hexo');
  const { deepMerge } = loadFromCheckout('hexo-util');
  const { parse } = loadFromCheckout('hexo-front-matter');
  const htmlParser = loadFromCheckout('parse5');
  const modules = await realpath(join(checkout, 'node_modules'));
  const tempRoot = await realpath(tmpdir());
  const scratch = await mkdtemp(join(tempRoot, 'lightblog-hexo-'));

  try {
    for (const path of ['package.json', '_config.yml', '_config.butterfly.yml', 'themes/butterfly']) {
      await cp(join(checkout, path), join(scratch, path), { recursive: true });
    }
    await mkdir(join(scratch, 'source'));
    for (const folder of ['_posts', '_data']) {
      await copyIfPresent(join(checkout, 'source', folder), join(scratch, 'source', folder));
    }
    await symlink(modules, join(scratch, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');

    const site = new Hexo(scratch, { silent: true });
    await site.init();
    site.config.url = base.href.replace(/\/$/, '');
    site.config.root = base.pathname;
    await site.theme.process();
    site.theme.config = deepMerge(site.theme.config, site.config.theme_config);
    await site.source.process();

    const collection = site.model('Post');
    const sources = [...new Set(selectedFiles.map(file =>
      '_posts/' + file.replaceAll('\\', '/').replace(/^_posts\//, '')
    ))];
    const posts = sources.length ? sources.map(source => {
      const post = collection.findOne({ source });
      if (!post) throw new Error(`找不到文章：${source}`);
      return post;
    }) : collection.find({ published: true }).sort('source', 1).toArray();
    const entries = posts.map(post => describePost(post, base));
    checkUniqueSlugs(entries.map(entry => entry.slug), '文章');
    const references = new Map(bundle ? entries.map(({ post, path }) => [referencePath(new URL(post.permalink).pathname), path]) : []);
    const taxonomy = bundle && { categories: new Map(), tags: new Map(), categoryModel: site.model('Category') };
    const drafts = [];
    for (const entry of entries) {
      const { post } = entry;
      const rendered = await site.post.render(post.full_source, { ...post.toObject(), content: post._content });
      const html = prepareHtml(htmlParser, rendered.content, post.permalink, references, base.origin);
      drafts.push(toDraft(entry, parse(post.raw), html, taxonomy));
    }
    if (!bundle) return drafts;
    const categories = [...taxonomy.categories.values()];
    const tags = [...taxonomy.tags.values()];
    checkUniqueSlugs(categories.map(item => item.spec.slug), '分类');
    checkUniqueSlugs(tags.map(item => item.spec.slug), '标签');
    return { categories, tags, legacyPaths: entries.flatMap(({ path }) => [path, '/blog' + path]), posts: drafts };
  } finally {
    const target = await realpath(scratch);
    if (dirname(target) !== tempRoot) throw new Error(`临时目录不在预期位置：${target}`);
    await rm(target, { recursive: true, force: true });
  }
}

try {
  const { values, positionals: [directory, publishedUrl, ...files] } = parseArgs({
    options: { bundle: { type: 'boolean' } }, allowPositionals: true,
  });
  if (!directory || !publishedUrl) throw new Error(usage);
  // This blog's source dates are local to Shanghai unless Hexo specifies a zone.
  process.env.TZ = 'Asia/Shanghai';
  const output = await exportPosts(directory, publishedUrl, files, values.bundle);
  console.log(JSON.stringify(output, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
