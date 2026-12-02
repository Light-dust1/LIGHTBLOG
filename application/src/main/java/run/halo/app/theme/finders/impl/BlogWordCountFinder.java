package run.halo.app.theme.finders.impl;

import static run.halo.app.extension.index.query.Queries.and;
import static run.halo.app.extension.index.query.Queries.equal;
import static run.halo.app.extension.index.query.Queries.isNull;

import java.time.Duration;
import java.util.regex.Pattern;
import org.springframework.data.domain.Sort;
import org.springframework.util.ConcurrentLruCache;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;
import run.halo.app.content.PostService;
import run.halo.app.core.extension.content.Post;
import run.halo.app.extension.ListOptions;
import run.halo.app.extension.ReactiveExtensionClient;
import run.halo.app.extension.router.selector.FieldSelector;
import run.halo.app.extension.router.selector.LabelSelector;
import run.halo.app.theme.finders.Finder;

@Finder("blogWordCountFinder")
public class BlogWordCountFinder {

    // Match the published Butterfly and hexo-wordcount 6 rules without decoding HTML entities.
    private static final Pattern MARKUP = Pattern.compile(
            "<!--.*?-->|</?[A-Za-z][A-Za-z0-9:_-]*(?:\"[^\"]*\"|'[^']*'|[^'\"<>]++)*+>", Pattern.DOTALL);
    private static final Pattern CHINESE = Pattern.compile("[\\u4e00-\\u9fa5]");
    private static final Pattern WORDS = Pattern.compile("[a-zA-Z0-9_\\u0392-\\u03c9\\u0400-\\u04ff]+"
            + "|[\\u4e00-\\u9fff\\u3400-\\u4dbf\\uf900-\\ufaff\\u3040-\\u309f\\uac00-\\ud7af\\u0400-\\u04ff]+"
            + "|[äÄåÅöÖ]+|\\w+");

    private final ReactiveExtensionClient client;
    private final ConcurrentLruCache<Release, Mono<Long>> counts;

    public BlogWordCountFinder(ReactiveExtensionClient client, PostService postService) {
        this.client = client;
        counts = new ConcurrentLruCache<>(
                4096,
                release -> Mono.defer(() -> postService.getContent(release.snapshot(), release.baseSnapshot()))
                        .map(content -> wordCount(content.getContent()))
                        .cache(value -> Duration.ofDays(1), error -> Duration.ZERO, () -> Duration.ZERO));
    }

    public Mono<String> formattedTotal() {
        var options = new ListOptions();
        options.setLabelSelector(
                LabelSelector.builder().eq(Post.PUBLISHED_LABEL, "true").build());
        options.setFieldSelector(FieldSelector.of(and(
                isNull("metadata.deletionTimestamp"),
                equal("spec.deleted", "false"),
                equal("spec.visible", Post.VisibleEnum.PUBLIC.name()))));
        return client.listAll(Post.class, options, Sort.unsorted())
                .map(Post::getSpec)
                .filter(spec ->
                        StringUtils.hasText(spec.getReleaseSnapshot()) && StringUtils.hasText(spec.getBaseSnapshot()))
                .concatMap(spec -> counts.get(new Release(spec.getReleaseSnapshot(), spec.getBaseSnapshot())))
                .reduce(0L, Long::sum)
                .map(BlogWordCountFinder::format)
                .onErrorReturn("—");
    }

    static long wordCount(String html) {
        if (html == null) {
            return 0;
        }
        var clean = MARKUP.matcher(html).replaceAll("");
        var chinese = CHINESE.matcher(clean);
        var count = chinese.results().count();
        return count + WORDS.matcher(chinese.reset().replaceAll("")).results().count();
    }

    static String format(long words) {
        if (words < 1000) {
            return Long.toString(words);
        }
        var tenths = (words + 50) / 100;
        return tenths / 10 + (tenths % 10 == 0 ? "" : "." + tenths % 10) + "k";
    }

    private record Release(String snapshot, String baseSnapshot) {}
}
