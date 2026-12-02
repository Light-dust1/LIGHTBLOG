package run.halo.app.theme.dialect;

import java.util.ArrayDeque;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.parser.Parser;
import org.thymeleaf.engine.AbstractTemplateHandler;
import org.thymeleaf.model.ICloseElementTag;
import org.thymeleaf.model.IOpenElementTag;
import org.thymeleaf.model.IStandaloneElementTag;
import org.thymeleaf.model.IText;

/** Defers rendered Butterfly images before the browser can request them. */
public class BlogImageTemplateHandler extends AbstractTemplateHandler {
    private static final String PLACEHOLDER =
            "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    private static final Set<String> INERT = Set.of("script", "style", "textarea", "template", "noscript", "svg", "picture");
    private static final Pattern NOSCRIPT_END = Pattern.compile("<(?=/noscript)", Pattern.CASE_INSENSITIVE);
    private final ArrayDeque<String> skipped = new ArrayDeque<>();
    private boolean enabled;

    @Override
    public void handleOpenElement(IOpenElementTag tag) {
        var name = tag.getElementCompleteName().toLowerCase(Locale.ROOT);
        if (tag.hasAttribute("data-blog-defer-start")) {
            enabled = true;
        }
        if (enabled && INERT.contains(name)) {
            skipped.push(name);
        }
        super.handleOpenElement(tag);
    }

    @Override
    public void handleCloseElement(ICloseElementTag tag) {
        var name = tag.getElementCompleteName().toLowerCase(Locale.ROOT);
        if (name.equals(skipped.peek())) {
            skipped.pop();
        }
        super.handleCloseElement(tag);
    }

    @Override
    public void handleStandaloneElement(IStandaloneElementTag tag) {
        var src = tag.getAttributeValue("src");
        if (!enabled || !skipped.isEmpty() || !"img".equalsIgnoreCase(tag.getElementCompleteName())
                || tag.hasAttribute("data-lazy-src") || !deferSource(src)) {
            super.handleStandaloneElement(tag);
            return;
        }
        var factory = getContext().getModelFactory();
        var image = factory.setAttribute(tag, "data-lazy-src", src);
        if (tag.hasAttribute("srcset")) {
            image = factory.setAttribute(image, "data-lazy-srcset", tag.getAttributeValue("srcset"));
            image = factory.removeAttribute(image, "srcset");
        }
        image = factory.setAttribute(image, "src", PLACEHOLDER);
        image = factory.setAttribute(image, "data-blog-deferred", "true");
        image = factory.removeAttribute(image, "loading");
        super.handleStandaloneElement(image);
        super.handleText(factory.createText(noscript(tag.toString())));
    }

    @Override
    public void handleText(IText text) {
        var markup = text.getText();
        if (!enabled || !skipped.isEmpty() || !markup.toLowerCase(Locale.ROOT).contains("<img")) {
            super.handleText(text);
            return;
        }
        var document = Jsoup.parse(markup, "", Parser.htmlParser().setTrackPosition(true));
        var result = new StringBuilder(markup.length());
        int copied = 0;
        for (Element image : document.select("img[src]:not([data-lazy-src])")) {
            if (!deferSource(image.attr("src")) || image.parents().stream().anyMatch(e -> INERT.contains(e.normalName()))) {
                continue;
            }
            var range = image.sourceRange();
            if (!range.isTracked() || range.start().pos() < copied) {
                continue;
            }
            int start = range.start().pos();
            int end = range.end().pos();
            image.attr("data-lazy-src", image.attr("src")).attr("src", PLACEHOLDER)
                    .attr("data-blog-deferred", "true").removeAttr("loading");
            if (image.hasAttr("srcset")) {
                image.attr("data-lazy-srcset", image.attr("srcset")).removeAttr("srcset");
            }
            result.append(markup, copied, start).append(image.outerHtml()).append(noscript(markup.substring(start, end)));
            copied = end;
        }
        super.handleText(copied == 0 ? text : getContext().getModelFactory()
                .createText(result.append(markup, copied, markup.length())));
    }

    private static boolean deferSource(String value) {
        return value != null && !value.isBlank() && !value.stripLeading().regionMatches(true, 0, "data:", 0, 5);
    }

    private static String noscript(String image) {
        return "<noscript data-blog-image-fallback>" + NOSCRIPT_END.matcher(image).replaceAll("&lt;") + "</noscript>";
    }
}
