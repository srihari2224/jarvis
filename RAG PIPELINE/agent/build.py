"""
Deep Agent wiring (plan 3). The agent is the LLM identity for the whole
turn — Deep Agents owns the plan/call-tool/synthesize loop natively, no
hand-written LangGraph StateGraph this phase. One tool registered:
retrieval.
"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv

RAG_PIPELINE_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(RAG_PIPELINE_DIR / "retrieval"))
sys.path.insert(0, str(RAG_PIPELINE_DIR / "ingestion"))

load_dotenv(RAG_PIPELINE_DIR / ".env")

from deepagents import create_deep_agent  # noqa: E402
from langchain_groq import ChatGroq  # noqa: E402

from prompts import SYSTEM_PROMPT  # noqa: E402
from tool import retrieval  # noqa: E402


def build_agent():
    model = ChatGroq(
        model=os.environ["GROQ_MODEL"],
        api_key=os.environ["GROQ_API_KEY"],
        temperature=0.3,
        max_tokens=1200,
        reasoning_effort="medium",
    )
    return create_deep_agent(
        tools=[retrieval],
        system_prompt=SYSTEM_PROMPT,
        model=model,
    )
