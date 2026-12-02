package run.halo.app.theme.dialect;

import static org.assertj.core.api.Assertions.assertThat;
import static org.thymeleaf.templatemode.TemplateMode.HTML;

import java.util.Set;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.dialect.AbstractDialect;
import org.thymeleaf.dialect.IPostProcessorDialect;
import org.thymeleaf.postprocessor.IPostProcessor;
import org.thymeleaf.postprocessor.PostProcessor;
import org.thymeleaf.spring6.dialect.SpringStandardDialect;

class BlogImageTemplateHandlerTest {
    private final TemplateEngine engine = new TemplateEngine();

    BlogImageTemplateHandlerTest() {
        engine.setDialect(new SpringStandardDialect());
        engine.addDialect(new ImageTestDialect());
    }

    @Test
    void defersBothTemplateAndPublishedImagesWithNoScriptFallbacks() {
        var context = new Context();
        context.setVariable("cover", "/cover?one=1&two=2");
        context.setVariable("body", """
                <p>Hello&nbsp;<img id="published" src=/photo srcset="/large 2x" width="64" alt="测试">.</p>
                <template><img src="/album-source"></template>
                <picture><source srcset="/wide 2x"><img src="/picture"></picture>
                <script>const image = '<img src="/snippet">';</script>
                """);
        var rendered = engine.process("""
                <body>
                <img id="before" src="/before">
                <script data-blog-defer-start></script>
                <img id="template-image" th:src="${cover}" loading="lazy">
                <article th:utext="${body}"></article>
                </body>
                """, context);
        var parsed = Jsoup.parse(rendered);
        var template = parsed.selectFirst("#template-image[data-blog-deferred]");
        var published = parsed.selectFirst("#published[data-blog-deferred]");
        assertThat(template).isNotNull();
        assertThat(published).isNotNull();
        assertThat(template.attr("data-lazy-src")).isEqualTo("/cover?one=1&two=2");
        assertThat(template.attr("src")).startsWith("data:image/gif;");
        assertThat(template.hasAttr("loading")).isFalse();
        assertThat(published.attr("data-lazy-src")).isEqualTo("/photo");
        assertThat(published.attr("data-lazy-srcset")).isEqualTo("/large 2x");
        assertThat(published.hasAttr("srcset")).isFalse();
        assertThat(published.attr("alt")).isEqualTo("测试");
        assertThat(published.attr("width")).isEqualTo("64");
        assertThat(rendered).contains("Hello&nbsp;", "<noscript data-blog-image-fallback><img id=\"published\" src=/photo",
                "<template><img src=\"/album-source\"></template>",
                "<source srcset=\"/wide 2x\"><img src=\"/picture\">", "'<img src=\"/snippet\">'");
        assertThat(parsed.selectFirst("#before").hasAttr("data-lazy-src")).isFalse();
    }

    @Test
    void leavesUnmarkedPagesAndExistingLazySourcesAlone() {
        var regular = engine.process("<body><img src='/already-visible'></body>", new Context());
        assertThat(regular).contains("<img src='/already-visible'>").doesNotContain("data-lazy-src");
        var existing = engine.process("""
                <script data-blog-defer-start></script><img src="placeholder" data-lazy-src="original">
                <img src="data:image/png;base64,fake">
                """, new Context());
        assertThat(existing).contains("src=\"placeholder\" data-lazy-src=\"original\"", "data:image/png;base64,fake")
                .doesNotContain("data-blog-deferred");
    }

    @Test
    void keepsLiteralClosingTagsInsideFallbackAttributes() {
        var rendered = engine.process("""
                <script data-blog-defer-start></script><img src="/photo" alt="</NOSCRIPT><span>">
                """, new Context());
        assertThat(rendered).contains("<noscript data-blog-image-fallback><img src=\"/photo\""
                + " alt=\"&lt;/NOSCRIPT><span>\"></noscript>");
    }

    private static class ImageTestDialect extends AbstractDialect implements IPostProcessorDialect {
        ImageTestDialect() {
            super("Blog image test dialect");
        }

        @Override
        public int getDialectPostProcessorPrecedence() {
            return 1;
        }

        @Override
        public Set<IPostProcessor> getPostProcessors() {
            return Set.of(new PostProcessor(HTML, BlogImageTemplateHandler.class, 1));
        }
    }
}
