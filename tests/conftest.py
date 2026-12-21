"""Shared set-up: the collector is imported as a module; each test that needs a country's car list loads it."""
import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COLLECTOR = os.path.join(ROOT, "collector")
sys.path.insert(0, COLLECTOR)

import car_collector as cc  # noqa: E402

COUNTRIES = {
    "ca": {"config": os.path.join(ROOT, "cars_config.json"), "data": os.path.join(ROOT, "data")},
    "br": {"config": os.path.join(ROOT, "cars_config_br.json"), "data": os.path.join(ROOT, "data_br")},
}


def load(country):
    cc.load_config(COUNTRIES[country]["config"])
    return cc


@pytest.fixture(params=sorted(COUNTRIES))
def country(request):
    return request.param
