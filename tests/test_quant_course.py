import json
from pathlib import Path

from modules.training.build_quant_course import OUT_PATH, build_course


def test_quant_course_has_nine_complete_chapters_and_final_exam():
    course = build_course()
    assert len(course["modules"]) == 9
    assert len({m["id"] for m in course["modules"]}) == 9
    assert sum(len(m["lessons"]) for m in course["modules"]) == 53
    assert sum(len(m["exercises"]) for m in course["modules"]) == 27
    assert all(m.get("lab_id") for m in course["modules"])
    assert all(len(m["quiz"]) == 3 for m in course["modules"])

    exam = course["final_exam"]
    assert len(exam["part_a"]) == 33
    assert len(exam["part_b"]) == 5
    assert exam["max_points"] == 43


def test_generated_quant_course_json_matches_builder():
    generated = json.loads(OUT_PATH.read_text(encoding="utf-8"))
    assert generated == build_course()
