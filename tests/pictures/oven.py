"""Bakes things. Mostly on purpose."""

MAX = 250


def bake(what, temperature):
    if temperature > MAX:
        raise ValueError("that is a volcano")
    print(f"{what}: {temperature} degrees, 12 minutes")


bake("cinnamon bun", temperature=180)
bake("croissant", temperature="220")
