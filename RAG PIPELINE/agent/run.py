"""
CLI entrypoint — python run.py "question here" prints the agent's
final answer. Single-shot, no memory, no persisted thread (plan 3).
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from build import build_agent  # noqa: E402


def main() -> None:
    if len(sys.argv) != 2:
        print('Usage: python run.py "question here"')
        sys.exit(1)

    agent = build_agent()
    result = agent.invoke({"messages": [{"role": "user", "content": sys.argv[1]}]})
    final_message = result["messages"][-1]
    print(final_message.content)


if __name__ == "__main__":
    main()



