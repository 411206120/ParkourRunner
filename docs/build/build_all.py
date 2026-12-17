# -*- coding: utf-8 -*-
"""一鍵重新產生 docs/ 內所有文件（示意圖、企劃書、報告、簡報）。"""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = ["make_diagrams.py", "make_proposal.py", "make_report.py", "make_pptx.py"]

if __name__ == "__main__":
    for name in SCRIPTS:
        print(f"\n=== {name} ===")
        subprocess.run([sys.executable, str(HERE / name)], check=True)
    print("\n全部文件已重新產生。")
