package run.halo.app.theme.finders.impl;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class BlogWordCountFinderTest {

    @Test
    void countsRenderedTextUsingHexoRules() {
        assertThat(BlogWordCountFinder.wordCount("<p title='attribute > text'>你好 &amp; 世界 alpha_beta 123</p>"
                        + "<!-- ignored --> <code>æ åä</code> 한글 カタカナ " + "<p>данные Beta</p>"))
                .isEqualTo(11);
        assertThat(BlogWordCountFinder.wordCount("<!-- ignored\nmultiline --><p></p>"))
                .isZero();
    }

    @Test
    void roundsOnlyAfterSumming() {
        assertThat(BlogWordCountFinder.format(999)).isEqualTo("999");
        assertThat(BlogWordCountFinder.format(1000)).isEqualTo("1k");
        assertThat(BlogWordCountFinder.format(1049)).isEqualTo("1k");
        assertThat(BlogWordCountFinder.format(1050)).isEqualTo("1.1k");
    }
}
