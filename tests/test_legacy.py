import os
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from api.legacy import router


class PrintedCards(unittest.TestCase):
    def test_public_view_only(self):
        app = FastAPI()
        app.include_router(router)
        with TestClient(app) as client, patch.dict(os.environ, {"LEGACY_SUPABASE_URL": "https://original.supabase.co", "LEGACY_SUPABASE_ANON_KEY": "sb_publishable_test"}), patch("api.legacy.httpx.get") as fetch:
            req = httpx.Request("GET", "https://original.supabase.co")
            fetch.return_value = httpx.Response(200, request=req, json=[{"display_name":"Existing Owner", "email":"private@example.test", "about":"<Business>", "website":"https://example.test"}])
            response = client.get("/p/existing-owner")
            self.assertEqual(response.status_code,200)
            self.assertIn("Existing Owner",response.text)
            self.assertIn("&lt;Business&gt;",response.text)
            self.assertNotIn("private@example.test",response.text)
            self.assertEqual(fetch.call_args.args,("https://original.supabase.co/rest/v1/public_profiles",))
            self.assertEqual(fetch.call_args.kwargs["params"]["slug"],"eq.existing-owner")
            fetch.return_value = httpx.Response(200, request=req, json=[])
            self.assertEqual(client.get("/p/existing-owner").status_code,404)
            fetch.return_value = httpx.Response(503, request=req)
            self.assertEqual(client.get("/p/existing-owner").status_code,503)

    def test_missing_or_privileged_key_refused(self):
        app = FastAPI()
        app.include_router(router)
        with TestClient(app) as client, patch.dict(os.environ, {"LEGACY_SUPABASE_URL":"https://original.supabase.co","LEGACY_SUPABASE_ANON_KEY":"sb_secret_test"}), patch("api.legacy.httpx.get") as fetch:
            self.assertEqual(client.get("/p/existing-owner").status_code,503)
            fetch.assert_not_called()
