from __future__ import annotations

import hashlib
import math
import re
from typing import Any, Literal

from chromadb.api.types import Documents, Embeddings


class ChineseHashEmbeddingFunction:
    """Small local embedding function that works without another model service.

    The vector is intentionally simple for this demo: Chinese characters, latin
    words, and short n-grams are hashed into a fixed-size vector, then normalized
    so Chroma can use cosine distance.
    """

    def __init__(self, dim: int = 512) -> None:
        self.dim = dim

    @staticmethod
    def name() -> str:
        return "chinese_hash_embedding"

    @staticmethod
    def build_from_config(config: dict[str, Any]) -> "ChineseHashEmbeddingFunction":
        return ChineseHashEmbeddingFunction(dim=int(config.get("dim", 512)))

    def get_config(self) -> dict[str, Any]:
        return {"dim": self.dim}

    def default_space(self) -> Literal["cosine"]:
        return "cosine"

    def supported_spaces(self) -> list[Literal["cosine", "l2", "ip"]]:
        return ["cosine", "l2", "ip"]

    def __call__(self, input: Documents) -> Embeddings:
        return [self._embed(document or "") for document in input]

    def embed_query(self, input: Documents) -> Embeddings:
        return self.__call__(input)

    def _embed(self, text: str) -> list[float]:
        vector = [0.0] * self.dim
        normalized = re.sub(r"\s+", " ", text.lower()).strip()
        if not normalized:
            return vector

        tokens = re.findall(r"[\u4e00-\u9fff]|[a-z0-9]+", normalized)
        features: list[str] = []
        features.extend(tokens)
        features.extend(
            "".join(tokens[index : index + 2]) for index in range(len(tokens) - 1)
        )
        features.extend(
            "".join(tokens[index : index + 3]) for index in range(len(tokens) - 2)
        )

        for feature in features:
            digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
            bucket = int.from_bytes(digest[:4], "little") % self.dim
            sign = 1.0 if digest[4] % 2 == 0 else -1.0
            vector[bucket] += sign

        norm = math.sqrt(sum(value * value for value in vector))
        if norm == 0:
            return vector
        return [value / norm for value in vector]
