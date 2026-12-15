# Samples the default Windows playback device's peak meter and prints the max peak (0.0 - 1.0).
# Prints "READY" once sampling has started so callers know when to start making noise.
# Stops early once the peak reaches -StopAt.
param([double]$Seconds = 5, [double]$StopAt = 2)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] public class MMDeviceEnumeratorComObject { }

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDevice {
    int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
}

[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioMeterInformation {
    int GetPeakValue(out float peak);
}

public static class PeakMeter {
    static IAudioMeterInformation Open() {
        var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
        IMMDevice device;
        Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out device));
        var iid = typeof(IAudioMeterInformation).GUID;
        object meter;
        Marshal.ThrowExceptionForHR(device.Activate(ref iid, 23, IntPtr.Zero, out meter));
        return (IAudioMeterInformation)meter;
    }

    public static float Measure(int milliseconds, float stopAt) {
        var meter = Open();
        Console.WriteLine("READY");
        float max = 0;
        var end = DateTime.UtcNow.AddMilliseconds(milliseconds);
        while (DateTime.UtcNow < end && max < stopAt) {
            float peak;
            meter.GetPeakValue(out peak);
            if (peak > max) { max = peak; }
            System.Threading.Thread.Sleep(5);
        }
        return max;
    }
}
'@

$peak = [PeakMeter]::Measure([int]($Seconds * 1000), [single]$StopAt)
Write-Output ([string]::Format([Globalization.CultureInfo]::InvariantCulture, 'PEAK {0:F6}', $peak))
