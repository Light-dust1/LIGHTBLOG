package run.halo.app.theme.finders.impl;

import java.time.ZoneId;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import reactor.core.publisher.Mono;
import run.halo.app.extension.ListResult;
import run.halo.app.theme.finders.Finder;
import run.halo.app.theme.finders.vo.PostArchiveVo;
import run.halo.app.theme.router.TitleVisibilityIdentifyCalculator;

@Finder("blogArchiveFinder")
@RequiredArgsConstructor
public class BlogArchiveFinder {

    private static final ZoneId BLOG_ZONE = ZoneId.of("Asia/Shanghai");

    private final PostFinderImpl postFinder;
    private final TitleVisibilityIdentifyCalculator titleVisibility;

    public Mono<ListResult<PostArchiveVo>> archives(Integer page, Integer size, String year, String month, Locale locale) {
        return postFinder.archivesInZone(page, size, year, month, BLOG_ZONE)
                .doOnNext(result -> result.get()
                        .flatMap(archive -> archive.getMonths().stream())
                        .flatMap(group -> group.getPosts().stream())
                        .forEach(post -> post.getSpec().setTitle(titleVisibility.calculateTitle(
                                post.getSpec().getTitle(), post.getSpec().getVisible(), locale))));
    }
}
