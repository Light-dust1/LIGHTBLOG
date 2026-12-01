package run.halo.app.content.comment;

import static org.assertj.core.api.Assertions.assertThat;

import com.google.common.net.InetAddresses;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import run.halo.app.core.extension.content.Comment;
import run.halo.app.extension.Metadata;
import run.halo.app.infra.properties.HaloProperties;

class CommentDisplayTest {
    private final HaloProperties properties = new HaloProperties();
    private final HttpHeaders headers = new HttpHeaders();

    @Test
    void acceptsOnlyOnePlaceFromTheConfiguredSocketPeer() {
        properties.setCommentRegionProxies(Set.of("192.0.2.12"));
        var display = new CommentDisplay(properties);
        var proxy = InetAddresses.forString("192.0.2.12");
        headers.set(CommentDisplay.HEADER, "%E6%B5%99%E6%B1%9F%20%E6%9D%AD%E5%B7%9E");
        assertThat(display.region(proxy, headers)).isEqualTo("浙江 杭州");
        headers.set("X-Forwarded-For", "192.0.2.12");
        assertThat(display.region(InetAddresses.forString("192.0.2.13"), headers))
                .isEqualTo("未知地区");
        assertThat(display.region(null, headers)).isEqualTo("未知地区");
        headers.add(CommentDisplay.HEADER, "上海");
        assertThat(display.region(proxy, headers)).isEqualTo("未知地区");
        for (var invalid : new String[] {"", "%ZZ", "192.0.2.5", "2001:db8::1", "a@example.org", "city\nregion"}) {
            headers.set(CommentDisplay.HEADER, invalid);
            assertThat(display.region(proxy, headers)).isEqualTo("未知地区");
        }
    }

    @Test
    void identifiesDirectLocalPeersAndDoesNotGuessForwardedLocations() {
        var display = new CommentDisplay(properties);
        headers.set(CommentDisplay.HEADER, "杭州");
        assertThat(display.region(InetAddresses.forString("::1"), headers)).isEqualTo("本地");
        assertThat(display.region(InetAddresses.forString("fd00::1"), headers)).isEqualTo("本地");
        assertThat(display.region(InetAddresses.forString("192.0.2.21"), headers))
                .isEqualTo("未知地区");
        headers.set("X-Forwarded-For", "192.0.2.1");
        assertThat(display.region(InetAddresses.forString("127.0.0.1"), headers))
                .isEqualTo("未知地区");
    }

    @Test
    void legacyMessagesAndGuestNamesDoNotConferAdministratorStatus() {
        var owner = new Comment.CommentOwner();
        owner.setDisplayName("站长");
        owner.setKind("User");
        assertThat(CommentDisplay.isSiteOwner(owner)).isFalse();
        owner.setAnnotations(Map.of(CommentDisplay.SITE_OWNER, "true"));
        assertThat(CommentDisplay.isSiteOwner(owner)).isTrue();
        owner.setKind("Email");
        assertThat(CommentDisplay.isSiteOwner(owner)).isFalse();
        var metadata = new Metadata();
        assertThat(CommentDisplay.regionOf(metadata)).isEqualTo("未知地区");
        metadata.setAnnotations(Map.of(CommentDisplay.REGION, "192.0.2.7"));
        assertThat(CommentDisplay.regionOf(metadata)).isEqualTo("未知地区");
    }
}
