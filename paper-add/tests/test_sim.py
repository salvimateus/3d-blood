"""Physics checks of the Blood simulator. Run: .venv/bin/python -m unittest discover -s tests -v"""

import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))

import addsim  # noqa: E402

DT = 1.0 / 240.0
MASS = 50.0498
QUATS = addsim.QUATS


def rest(height=0.882416):
    """The initial pose of MimicKit: standing, arms down."""
    q = np.zeros(addsim.NQ, np.float32)
    q[2] = height
    for at in QUATS:
        q[at + 3] = 1.0
    return q


def vec(n):
    return np.zeros(n, np.float32)


class Physics(unittest.TestCase):
    def test_free_fall_keeps_energy_and_horizontal_momentum(self):
        rng = np.random.default_rng(3)
        q, v, warm = rest(50.0), vec(addsim.NV), vec(addsim.WARM)
        v[:] = rng.uniform(-1.0, 1.0, addsim.NV)
        start = addsim.physics(q, v, vec(addsim.NU), -1.0, 0, warm)
        end = addsim.physics(q, v, vec(addsim.NU), -1.0, 240, warm)
        total0, total1 = start[0] + start[1], end[0] + end[1]
        # Semi-implicit Euler drifts by about m g^2 h t / 2, which is 10 J here.
        self.assertLess(abs(total1 - total0), 15.0, (start, end))
        self.assertAlmostEqual(float(end[2]), float(start[2]), delta=0.6)
        self.assertAlmostEqual(float(end[3]), float(start[3]), delta=0.6)
        self.assertAlmostEqual(float(end[4] - start[4]), -MASS * 9.81, delta=2.0)

    def test_motors_do_not_move_the_center_of_mass_in_flight(self):
        q, v, warm = rest(50.0), vec(addsim.NV), vec(addsim.WARM)
        target = vec(addsim.NU)
        target[[6, 10, 14, 21]] = 1.2
        out = addsim.physics(q, v, target, 1.0, 120, warm)
        self.assertLess(abs(float(out[2])), 2.0)
        self.assertLess(abs(float(out[3])), 2.0)
        self.assertAlmostEqual(float(out[4]), -MASS * 9.81 * 120 * DT, delta=1.5)

    def test_standing_body_rests_on_its_feet(self):
        q, v, warm = rest(), vec(addsim.NV), vec(addsim.WARM)
        addsim.physics(q, v, vec(addsim.NU), 1.0, 240 * 3, warm)
        self.assertGreater(float(q[2]), 0.84)
        self.assertLess(float(np.abs(v).max()), 0.3, v)

    def test_limp_body_falls_and_stays_on_the_ground(self):
        q, v, warm = rest(1.2), vec(addsim.NV), vec(addsim.WARM)
        v[0] = 1.0
        out = addsim.physics(q, v, vec(addsim.NU), 0.0, 240 * 6, warm)
        self.assertTrue(np.all(np.isfinite(q)) and np.all(np.isfinite(v)))
        self.assertLess(float(q[2]), 0.35)
        self.assertGreater(float(q[2]), 0.02)
        self.assertLess(float(out[0]), 2.0)

    def test_control_step_matches_mujoco(self):
        """Eight substeps with motors, contacts and limits, against MuJoCo C on the model that Newton builds."""
        import compare_mujoco

        q, v = rest(), vec(addsim.NV)
        target = vec(addsim.NU)
        target[[6, 10, 14, 21]] = 0.4
        want_q, want_v = compare_mujoco.step(q, v, target, 8)
        addsim.physics(q, v, target, 1.0, 8, vec(addsim.WARM))
        got_q, got_v = compare_mujoco.to_mj(q, v)
        np.testing.assert_allclose(got_q, want_q, atol=1e-3)
        np.testing.assert_allclose(got_v, want_v, atol=5e-2)

    def test_environments_give_the_same_result_with_any_thread_count(self):
        motions = addsim.Motions([("humanoid_walk", 1.0, "")])
        results = []
        for threads in (1, 6):
            envs = addsim.Envs(motions, 64, threads=threads, seed=5)
            envs.reset()
            for _ in range(20):
                envs.step(np.zeros((64, addsim.NU), np.float32))
            results.append(envs.state.copy())
        np.testing.assert_array_equal(results[0], results[1])


if __name__ == "__main__":
    unittest.main()
