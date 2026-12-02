package run.halo.app.theme;

import static java.nio.charset.StandardCharsets.UTF_8;
import static run.halo.app.extension.index.query.Queries.equal;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import run.halo.app.core.extension.content.Post;
import run.halo.app.extension.ListOptions;
import run.halo.app.extension.PageRequestImpl;
import run.halo.app.infra.SystemConfigFetcher;
import run.halo.app.infra.SystemSetting.ThemeRouteRules;
import run.halo.app.theme.finders.PostPublicQueryService;
import run.halo.app.theme.finders.ThemeFinder;
import run.halo.app.theme.finders.vo.ListedPostVo;
import tools.jackson.databind.json.JsonMapper;

/** Resolves public old links declared by the current theme's route table. */
@Component
@RequiredArgsConstructor
@Slf4j
public class LegacyHtmlRedirects {
    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final Map<String, String> BLOG = Map.of("channel", "blog");
    private static final List<String> ARCHIVE_LABELS =
            List.of("content.halo.run/archive-year", "content.halo.run/archive-month", "content.halo.run/archive-day");

    private final ThemeFinder themes;
    private final PostPublicQueryService posts;
    private final SystemConfigFetcher settings;

    public Mono<URI> resolve(ServerRequest request, ThemeContext theme) {
        if ((!request.method().equals(HttpMethod.GET) && !request.method().equals(HttpMethod.HEAD))
                || theme.getPath() == null) {
            return Mono.empty();
        }
        var slug = decodedPath(request.requestPath().pathWithinApplication().value());
        if (slug == null || slug.isBlank()) {
            return Mono.empty();
        }
        var path = theme.getPath().resolve("templates/assets/legacy-routes.json");
        return DataBufferUtils.join(DataBufferUtils.read(path, new DefaultDataBufferFactory(), 4096), 16384)
                .subscribeOn(Schedulers.boundedElastic())
                .map(buffer -> {
                    try {
                        return MAPPER.readValue(buffer.toString(UTF_8), Rules.class);
                    } finally {
                        DataBufferUtils.release(buffer);
                    }
                })
                .flatMap(rules -> Mono.justOrEmpty(rules.target(slug))
                        .flatMap(target -> resolveTarget(request, theme, rules, target)))
                .onErrorResume(error -> {
                    log.debug("Could not resolve theme legacy redirect", error);
                    return Mono.empty();
                });
    }

    private Mono<URI> resolveTarget(ServerRequest request, ThemeContext theme, Rules rules, Target target) {
        if (target.route != null && !target.route.equals("home")) {
            return settings.fetch(ThemeRouteRules.GROUP, ThemeRouteRules.class)
                    .defaultIfEmpty(ThemeRouteRules.empty())
                    .flatMap(value -> {
                        var prefix =
                                switch (target.route) {
                                    case "archives" -> value.getArchives();
                                    case "categories" -> value.getCategories();
                                    case "tags" -> value.getTags();
                                    default -> null;
                                };
                        if (prefix == null) {
                            return Mono.empty();
                        }
                        return uriFor(request, rules, prefix + suffix(target.suffix), target.params);
                    });
        }
        var fallback = uriFor(request, rules, target.route == null ? "/" : suffix(target.suffix), target.params);
        if (target.kind == null) {
            return fallback;
        }
        if (target.kind.equals("blogPost")) {
            return resolvePost(request, rules, target, null).switchIfEmpty(fallback);
        }
        return themes.getByName(theme.getName())
                .flatMap(current -> {
                    var category = collection(current.getConfig(), target.kind);
                    if (category.isBlank() && target.kind.equals("albums") && rules.builtInAlbums.contains(target.id)) {
                        return uriFor(request, rules, "/", parameters("channel", "album", "album", target.id));
                    }
                    if (target.kind.equals("growth")) {
                        return resolvePost(request, rules, target, category.isBlank() ? null : category);
                    }
                    return category.isBlank() ? Mono.empty() : resolvePost(request, rules, target, category);
                })
                .switchIfEmpty(fallback);
    }

    private Mono<URI> resolvePost(ServerRequest request, Rules rules, Target target, String category) {
        var query = ListOptions.builder()
                .fieldQuery(equal("spec.slug", target.id))
                .andQuery(equal("spec.visible", Post.VisibleEnum.PUBLIC.name()));
        if (category != null) {
            query.andQuery(equal("spec.categories", category));
        }
        return posts.list(query.build(), PageRequestImpl.of(1, 10))
                .flatMapIterable(result -> result.getItems())
                .filter(post -> matchesDate(post, target.date))
                .next()
                .flatMap(post -> switch (target.kind) {
                    case "growth" ->
                        uriFor(
                                request,
                                rules,
                                "/",
                                parameters(
                                        "channel",
                                        "growth",
                                        "view",
                                        "post",
                                        "entry",
                                        post.getMetadata().getName()));
                    case "blogAlbums" ->
                        uriFor(
                                request,
                                rules,
                                "/",
                                parameters(
                                        "channel",
                                        "blog",
                                        "view",
                                        "gallery-photo",
                                        "entry",
                                        post.getMetadata().getName()));
                    default -> uriFor(request, rules, post.getStatus().getPermalink(), Map.of());
                });
    }

    private static String collection(JsonNode config, String kind) {
        if (config == null) {
            return "";
        }
        return kind.equals("growth")
                ? config.path("exhibition").path("growth").asText("")
                : config.path("collections")
                        .path(kind.equals("blogAlbums") ? "albums" : kind)
                        .asText("");
    }

    private static boolean matchesDate(ListedPostVo post, List<String> date) {
        if (date.isEmpty()) {
            return true;
        }
        var metadata = post.getMetadata();
        var annotations = metadata.getAnnotations();
        var sourceDate = annotations == null ? null : annotations.get("lightblog.run/hexo-legacy-date");
        if (sourceDate != null && !sourceDate.isEmpty()) {
            return sourceDate.equals(String.join("-", date));
        }
        var labels = metadata.getLabels();
        return labels != null
                && date.equals(ARCHIVE_LABELS.stream().map(labels::get).toList());
    }

    private static Mono<URI> uriFor(ServerRequest request, Rules rules, String path, Map<String, String> params) {
        if (path == null || path.isBlank()) {
            return Mono.empty();
        }
        var permalink = UriComponentsBuilder.fromUriString(path).build();
        var requested = request.uri();
        if (permalink.getHost() != null || permalink.getScheme() != null) {
            if (!requested.getScheme().equals(permalink.getScheme())
                    || !requested.getHost().equals(permalink.getHost())
                    || requested.getPort() != permalink.getPort()
                    || permalink.getUserInfo() != null) {
                return Mono.empty();
            }
        }
        if (permalink.getPath() == null) {
            return Mono.empty();
        }
        var route = UriUtils.decode(permalink.getPath(), UTF_8);
        if (route.startsWith("//") || decodedPath(permalink.getPath()) == null) {
            return Mono.empty();
        }
        if (!route.startsWith("/")) {
            route = "/" + route;
        }
        var context = request.requestPath().contextPath().value();
        if (!context.isEmpty() && !route.equals(context) && !route.startsWith(context + "/")) {
            route = context + route;
        }
        if (trimSlashes(route).equals(decodedPath(request.requestPath().value()))) {
            return Mono.empty();
        }
        var query = new LinkedMultiValueMap<String, String>();
        permalink
                .getQueryParams()
                .forEach((key, values) -> query.addAll(
                        UriUtils.decode(key, UTF_8),
                        values.stream()
                                .map(value -> value == null ? "" : UriUtils.decode(value, UTF_8))
                                .toList()));
        request.queryParams().forEach((key, values) -> {
            if (!rules.reserved.contains(key) && !query.containsKey(key)) {
                query.addAll(key, values);
            }
        });
        params.forEach(query::set);
        var location = UriComponentsBuilder.fromPath(UriUtils.encodePath(route, UTF_8));
        query.forEach((key, values) -> location.queryParam(
                UriUtils.encode(key, UTF_8),
                values.stream()
                        .map(value -> UriUtils.encode(value == null ? "" : value, UTF_8))
                        .toList()));
        return Mono.just(location.build(true).toUri());
    }

    private static Map<String, String> parameters(String... values) {
        var params = new LinkedHashMap<String, String>();
        for (int i = 0; i < values.length; i += 2) {
            params.put(values[i], values[i + 1]);
        }
        return params;
    }

    private static String decodedPath(String path) {
        var segments = new ArrayList<String>();
        for (var part : trimSlashes(path).split("/", -1)) {
            String segment;
            try {
                segment = UriUtils.decode(part, UTF_8);
            } catch (IllegalArgumentException e) {
                return null;
            }
            if (segment.contains("/")
                    || segment.contains("\\")
                    || segment.contains("\uFFFD")
                    || segment.equals(".")
                    || segment.equals("..")) {
                return null;
            }
            segments.add(segment);
        }
        return String.join("/", segments);
    }

    private static String trimSlashes(String path) {
        return path.replaceFirst("^/+", "").replaceFirst("/+$", "");
    }

    private static String suffix(List<String> segments) {
        return segments.isEmpty() ? "" : "/" + String.join("/", segments);
    }

    record Target(
            Map<String, String> params, String kind, String id, String route, List<String> suffix, List<String> date) {}

    record Detail(String pattern, String kind, Map<String, String> params) {}

    record Rules(
            Map<String, Map<String, String>> fixed,
            Set<String> builtInAlbums,
            Set<String> reserved,
            String identifier,
            String blogSlug,
            String dated,
            String archiveSuffix,
            String paginationSuffix,
            String growthGallery,
            List<Detail> details) {
        Target target(String slug) {
            if (slug.equals("app")) {
                return null;
            }
            var exact = fixed.get(slug);
            if (exact != null) {
                return new Target(exact, null, null, null, List.of(), List.of());
            }
            var post = Pattern.compile(dated).matcher(slug);
            if (post.matches() && post.group(4).matches(blogSlug)) {
                return new Target(
                        BLOG,
                        "blogPost",
                        post.group(4),
                        null,
                        List.of(),
                        List.of(post.group(1), post.group(2), post.group(3)));
            }
            if (slug.equals("blog/index.html")) {
                return new Target(BLOG, null, null, null, List.of(), List.of());
            }
            if (slug.startsWith("blog/")) {
                var parts = slug.substring(5).replaceFirst("/index\\.html$", "").split("/", -1);
                var segments = Arrays.asList(parts).subList(1, parts.length);
                var tail = String.join("/", segments);
                if (parts[0].equals("page") && tail.matches("[1-9]\\d*")) {
                    return new Target(BLOG, null, null, "home", List.of("page", tail), List.of());
                }
                if ((parts[0].equals("archives") && tail.matches(archiveSuffix))
                        || ((parts[0].equals("tags") || parts[0].equals("categories"))
                                && (tail.isEmpty()
                                        || (segments.getFirst().matches(blogSlug)
                                                && (segments.size() == 1
                                                        || String.join("/", segments.subList(1, segments.size()))
                                                                .matches(paginationSuffix)))))) {
                    return new Target(Map.of(), null, null, parts[0], segments, List.of());
                }
            }
            if (Pattern.compile(growthGallery).matcher(slug).find()) {
                return new Target(Map.of("channel", "glimmer"), null, null, null, List.of(), List.of());
            }
            for (var detail : details) {
                var matcher = Pattern.compile(detail.pattern).matcher(slug);
                if (matcher.matches() && matcher.group(1).matches(identifier)) {
                    return new Target(detail.params, detail.kind, matcher.group(1), null, List.of(), List.of());
                }
            }
            return null;
        }
    }
}
