package oc.core.sim

import oc.core.model.WorldState

/**
 * SplitMix64 亂數流。每個子系統一條獨立的流，狀態存在世界裡，
 * 因此存檔→讀檔後亂數序列完全接續，可重現、可測試（D.3）。
 */
class Rng(private val world: WorldState, private val stream: String) {
    init {
        world.rngStates.getOrPut(stream) { world.meta.seed xor stream.hashCode().toLong() * -0x61c8864680b583ebL }
    }

    fun nextLong(): Long {
        var z = world.rngStates.getValue(stream) + -0x61c8864680b583ebL
        world.rngStates[stream] = z
        z = (z xor (z ushr 30)) * -0x40a7b892e31b1a47L
        z = (z xor (z ushr 27)) * -0x6b2fb644ecceee15L
        return z xor (z ushr 31)
    }

    /** [0, 1) */
    fun nextFloat(): Float = (nextLong() ushr 40).toFloat() / (1L shl 24).toFloat()

    fun nextInt(from: Int, toInclusive: Int): Int =
        if (toInclusive <= from) from else from + ((nextLong() ushr 1) % (toInclusive - from + 1)).toInt()

    fun chance(p: Float): Boolean = nextFloat() < p
}
