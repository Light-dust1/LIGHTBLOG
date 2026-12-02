package run.halo.app.theme;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpMethod;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.web.reactive.function.server.ServerRequest;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;
import run.halo.app.core.extension.content.Post;
import run.halo.app.extension.ListResult;
import run.halo.app.extension.Metadata;
import run.halo.app.infra.SystemConfigFetcher;
import run.halo.app.infra.SystemSetting.ThemeRouteRules;
import run.halo.app.theme.finders.PostPublicQueryService;
import run.halo.app.theme.finders.ThemeFinder;
import run.halo.app.theme.finders.vo.ListedPostVo;

class LegacyHtmlRedirectsTest {
    private final ThemeFinder themes = mock(ThemeFinder.class);
    private final PostPublicQueryService posts = mock(PostPublicQueryService.class);
    private final SystemConfigFetcher settings = mock(SystemConfigFetcher.class);
    private final LegacyHtmlRedirects redirects = new LegacyHtmlRedirects(themes, posts, settings);

    @TempDir
    private Path directory;

    private ThemeContext theme;

    @BeforeEach
    void prepare() throws IOException {
        theme = ThemeContext.builder().name("test").path(directory).build();
        var assets = Files.createDirectories(directory.resolve("templates/assets"));
        Files.writeString(assets.resolve("legacy-routes.json"), """
            {
              "fixed":{"about":{"channel":"profile"},"app":{"channel":"console"}},
              "builtInAlbums":["comet"],
              "reserved":["channel","view","entry","album","project"],
              "identifier":"^[a-z0-9-]+$",
              "blogSlug":"^[a-z0-9旧文-]+$",
              "dated":"^(?:blog/)?([0-9]{4})/([0-9]{2})/([0-9]{2})/([^/]+)(?:/index[.]html)?$",
              "archiveSuffix":"^(?:[0-9]{4}(?:/[0-9]{2})?)?$",
              "paginationSuffix":"^page/[1-9][0-9]*$",
              "growthGallery":"^build/gallery(?:/|$)",
              "details":[{"pattern":"^gallery/([^/]+)$","kind":"albums","params":{"channel":"glimmer"}}]
            }
            """);
        when(settings.fetch(ThemeRouteRules.GROUP, ThemeRouteRules.class))
                .thenReturn(Mono.just(ThemeRouteRules.empty()));
        when(themes.getByName("test")).thenReturn(Mono.empty());
    }

    @Test
    void usesConfiguredArchiveRouteAndPreservesQueryValues() {
        var routes = ThemeRouteRules.empty();
        routes.setArchives("/timeline");
        when(settings.fetch(ThemeRouteRules.GROUP, ThemeRouteRules.class)).thenReturn(Mono.just(routes));
        StepVerifier.create(redirects.resolve(
                        request(
                                HttpMethod.GET,
                                "/blog/archives/2025/08/index.html?channel=old&source=a%2Bb&tag=x&tag=y"),
                        theme))
                .expectNext(URI.create("/timeline/2025/08?source=a%2Bb&tag=x&tag=y"))
                .verifyComplete();
    }

    @Test
    void resolvesPublishedDatedPostAndEncodesItsCanonicalPathOnce() {
        when(posts.list(any(), any()))
                .thenReturn(Mono.just(new ListResult<>(1, 10, 1, List.of(post("/archives/%E6%97%A7%E6%96%87")))));
        StepVerifier.create(redirects.resolve(
                        request(HttpMethod.HEAD, "/2025/08/28/%E6%97%A7%E6%96%87/index.html?source=old"), theme))
                .expectNext(URI.create("/archives/%E6%97%A7%E6%96%87?source=old"))
                .verifyComplete();
    }

    @Test
    void rejectsOffsitePermalinksAndLeavesUnknownOrManagementPathsAlone() {
        when(posts.list(any(), any()))
                .thenReturn(Mono.just(new ListResult<>(1, 10, 1, List.of(post("https://outside.example/older")))));
        StepVerifier.create(redirects.resolve(request(HttpMethod.GET, "/2025/08/28/older"), theme))
                .expectNext(URI.create("/?channel=blog"))
                .verifyComplete();
        for (var path : List.of("/app", "/archives/unknown", "/gallery/a%2Fb", "/gallery/%E4")) {
            StepVerifier.create(redirects.resolve(request(HttpMethod.GET, path), theme))
                    .verifyComplete();
        }
        StepVerifier.create(redirects.resolve(request(HttpMethod.POST, "/about"), theme))
                .verifyComplete();
    }

    @Test
    void leavesNormalErrorRenderingAvailableWhenTheLookupFails() {
        when(posts.list(any(), any())).thenReturn(Mono.error(new IllegalStateException("lookup")));
        StepVerifier.create(redirects.resolve(request(HttpMethod.GET, "/2025/08/28/older"), theme))
                .verifyComplete();
    }

    private static ListedPostVo post(String permalink) {
        var metadata = new Metadata();
        metadata.setName("released");
        metadata.setAnnotations(Map.of("lightblog.run/hexo-legacy-date", "2025-08-28"));
        var status = new Post.PostStatus();
        status.setPermalink(permalink);
        return ListedPostVo.builder().metadata(metadata).status(status).build();
    }

    private static ServerRequest request(HttpMethod method, String path) {
        var exchange = MockServerWebExchange.from(
                MockServerHttpRequest.method(method, URI.create("https://lightblog.example" + path)));
        return ServerRequest.create(exchange, List.of());
    }
}
