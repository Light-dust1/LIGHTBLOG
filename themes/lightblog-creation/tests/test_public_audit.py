import unittest

from audit_public_pages import PAGES, landmarks, local_failures


class LocalAuditTests(unittest.TestCase):
    def setUp(self):
        self.routes = {
            name: {"status": 200, "elements": {selector: {"count": 1} for selector in landmarks(name, "local", selectors)}}
            for name, _, _, *selectors in PAGES
        }

    def test_all_required_routes_pass(self):
        self.assertEqual(local_failures(self.routes), [])

    def test_missing_page_result_and_failed_navigation_stop_the_release(self):
        del self.routes["home"]
        self.routes["gallery-alias"]["status"] = 404
        self.routes["blog-gallery-photos"] = {"error": "No album detail link"}
        self.assertEqual(local_failures(self.routes), [
            "home: missing result", "gallery-alias: HTTP 404", "blog-gallery-photos: No album detail link",
        ])

    def test_http_200_does_not_hide_missing_content_or_broken_scripts(self):
        self.routes["chronicle-reader"]["elements"][".post-body"]["count"] = 0
        article = self.routes["blog-article"]
        article["errors"] = ["Uncaught: navigation failed"]
        article["asset_errors"] = [{"url": "http://localhost/themes/example/reader.js", "status": 404}]
        self.assertEqual(local_failures(self.routes), [
            "chronicle-reader: missing .post-body",
            "blog-article: JavaScript Uncaught: navigation failed",
            "blog-article: asset HTTP 404 http://localhost/themes/example/reader.js",
        ])


if __name__ == "__main__":
    unittest.main()
