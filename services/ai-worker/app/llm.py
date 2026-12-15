import json
import re
from typing import Protocol


class LLM(Protocol):
    def generate_json(self, system: str, prompt: str) -> dict: ...


def parse_json(text: str) -> dict:
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", (text or "").strip())
    data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("The model did not return a JSON object")
    return data


class GeminiLLM:
    """Thin wrapper over the google-genai SDK. Only transcript text is ever sent, never audio."""

    def __init__(self, api_key: str, model: str):
        from google import genai  # pip install -r requirements-llm.txt

        self.client, self.model = genai.Client(api_key=api_key), model

    def generate_json(self, system: str, prompt: str) -> dict:
        from google.genai import types

        resp = self.client.models.generate_content(
            model=self.model, contents=prompt,
            config=types.GenerateContentConfig(system_instruction=system, response_mime_type="application/json", temperature=0.2),
        )
        return parse_json(resp.text)
