using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using Microsoft.Win32;

namespace PolyKitInstaller
{
    public partial class InstallerWindow
    {
        private void StartAmbientAnimations()
        {
            DoubleAnimation glowAnim1 = new DoubleAnimation(0.28, 0.44, TimeSpan.FromSeconds(3.2));
            glowAnim1.AutoReverse = true;
            glowAnim1.RepeatBehavior = RepeatBehavior.Forever;
            _ambientGlow1.BeginAnimation(OpacityProperty, glowAnim1);

            DoubleAnimation glowAnim2 = new DoubleAnimation(0.16, 0.28, TimeSpan.FromSeconds(4.1));
            glowAnim2.AutoReverse = true;
            glowAnim2.RepeatBehavior = RepeatBehavior.Forever;
            _ambientGlow2.BeginAnimation(OpacityProperty, glowAnim2);
        }

        private void StartInstallVisualEffects()
        {
            RotateTransform rt = _haloRing.RenderTransform as RotateTransform;
            if (rt != null)
            {
                DoubleAnimation spin = new DoubleAnimation(0, 360, TimeSpan.FromSeconds(2.1));
                spin.RepeatBehavior = RepeatBehavior.Forever;
                rt.BeginAnimation(RotateTransform.AngleProperty, spin);
            }

            ShowTip(0);
            _tipTimer = new DispatcherTimer();
            _tipTimer.Interval = TimeSpan.FromSeconds(3.5);
            _tipTimer.Tick += delegate(object sender, EventArgs e)
            {
                int next = (_tipIndex + 1) % InstallerHints.Tips.Length;
                DoubleAnimation fadeOut = new DoubleAnimation(1, 0.25, TimeSpan.FromMilliseconds(160));
                fadeOut.Completed += delegate(object s2, EventArgs e2)
                {
                    ShowTip(next);
                    DoubleAnimation fadeIn = new DoubleAnimation(0.25, 1, TimeSpan.FromMilliseconds(220));
                    _tipCard.BeginAnimation(OpacityProperty, fadeIn);
                };
                _tipCard.BeginAnimation(OpacityProperty, fadeOut);
            };
            _tipTimer.Start();
        }

        private void StopInstallVisualEffects()
        {
            if (_tipTimer != null)
            {
                _tipTimer.Stop();
                _tipTimer = null;
            }
            RotateTransform rt = _haloRing.RenderTransform as RotateTransform;
            if (rt != null)
            {
                rt.BeginAnimation(RotateTransform.AngleProperty, null);
            }
        }

        private void UpdateInstallProgress(int pct, string msg)
        {
            int clamped = Math.Max(0, Math.Min(100, pct));
            _installSubtext.Text = msg;
            _progressPctText.Text = clamped + "%";
            double trackWidth = _progressTrack.ActualWidth > 0 ? _progressTrack.ActualWidth : 492;
            double targetW = Math.Max(14, (trackWidth * clamped) / 100.0);

            DoubleAnimation anim = new DoubleAnimation(targetW, TimeSpan.FromMilliseconds(180));
            anim.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
            _progressFill.BeginAnimation(WidthProperty, anim);
        }

        private void SpawnCelebrationConfetti()
        {
            _confettiCanvas.Children.Clear();
            Random rng = new Random();
            Color[] palette = new Color[]
            {
                (Color)ColorConverter.ConvertFromString("#E2722E"),
                (Color)ColorConverter.ConvertFromString("#F3A85A"),
                (Color)ColorConverter.ConvertFromString("#69C491"),
                (Color)ColorConverter.ConvertFromString("#F7F3EE"),
                (Color)ColorConverter.ConvertFromString("#D98E4E")
            };

            double originX = 362;
            double originY = 120;
            for (int i = 0; i < 30; i++)
            {
                Rectangle piece = new Rectangle
                {
                    Width = rng.Next(5, 10),
                    Height = rng.Next(4, 7),
                    RadiusX = 2,
                    RadiusY = 2,
                    Fill = new SolidColorBrush(palette[i % palette.Length]),
                    Opacity = 0.95
                };
                RotateTransform rot = new RotateTransform(rng.Next(0, 360));
                piece.RenderTransform = rot;
                Canvas.SetLeft(piece, originX);
                Canvas.SetTop(piece, originY);
                _confettiCanvas.Children.Add(piece);

                double angle = (Math.PI * 2 * i) / 30.0 + (rng.NextDouble() * 0.25);
                double dist = rng.Next(80, 240);
                double endX = originX + Math.Cos(angle) * dist;
                double endY = originY + Math.Sin(angle) * (dist * 0.68) + 65;

                DoubleAnimation ax = new DoubleAnimation(originX, endX, TimeSpan.FromMilliseconds(850 + rng.Next(0, 350)));
                ax.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
                DoubleAnimation ay = new DoubleAnimation(originY, endY, TimeSpan.FromMilliseconds(850 + rng.Next(0, 350)));
                ay.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
                DoubleAnimation ao = new DoubleAnimation(0.95, 0.0, TimeSpan.FromMilliseconds(1100));
                ao.BeginTime = TimeSpan.FromMilliseconds(350);

                piece.BeginAnimation(Canvas.LeftProperty, ax);
                piece.BeginAnimation(Canvas.TopProperty, ay);
                piece.BeginAnimation(OpacityProperty, ao);
            }
        }

        public void RenderAllPreviewScreens(string outputDir)
        {
            Directory.CreateDirectory(outputDir);
            _rootCard.Effect = null;

            _screenWelcome.BeginAnimation(OpacityProperty, null);
            _screenWelcome.Opacity = 1;
            _screenInstalling.BeginAnimation(OpacityProperty, null);
            _screenInstalling.Opacity = 1;
            _screenReady.BeginAnimation(OpacityProperty, null);
            _screenReady.Opacity = 1;
            _screenUninstall.BeginAnimation(OpacityProperty, null);
            _screenUninstall.Opacity = 1;

            RenderSingleScreen(System.IO.Path.Combine(outputDir, "welcome.png"), delegate()
            {
                _screenWelcome.Visibility = Visibility.Visible;
                _screenInstalling.Visibility = Visibility.Collapsed;
                _screenReady.Visibility = Visibility.Collapsed;
                _screenUninstall.Visibility = Visibility.Collapsed;
            });

            RenderSingleScreen(System.IO.Path.Combine(outputDir, "installing.png"), delegate()
            {
                _screenWelcome.Visibility = Visibility.Collapsed;
                _screenInstalling.Visibility = Visibility.Visible;
                _screenReady.Visibility = Visibility.Collapsed;
                _screenUninstall.Visibility = Visibility.Collapsed;
                _installSubtext.Text = "Extracting application files... 64%";
                _progressPctText.Text = "64%";
                _progressFill.Width = 315;
            });

            // Every tip, so that a long one that does not fit is seen before release.
            for (int i = 0; i < InstallerHints.Tips.Length; i++)
            {
                RenderSingleScreen(System.IO.Path.Combine(outputDir, "tip-" + (i + 1) + ".png"), delegate()
                {
                    ShowTip(i);
                });
            }

            RenderSingleScreen(System.IO.Path.Combine(outputDir, "ready.png"), delegate()
            {
                _screenWelcome.Visibility = Visibility.Collapsed;
                _screenInstalling.Visibility = Visibility.Collapsed;
                _screenReady.Visibility = Visibility.Visible;
                _screenUninstall.Visibility = Visibility.Collapsed;
            });

            RenderSingleScreen(System.IO.Path.Combine(outputDir, "uninstall.png"), delegate()
            {
                _screenWelcome.Visibility = Visibility.Collapsed;
                _screenInstalling.Visibility = Visibility.Collapsed;
                _screenReady.Visibility = Visibility.Collapsed;
                _screenUninstall.Visibility = Visibility.Visible;
            });
        }

        private void RenderSingleScreen(string outPath, Action setup)
        {
            setup();
            _rootCard.Measure(new Size(780, 500));
            _rootCard.Arrange(new Rect(0, 0, 780, 500));
            _rootCard.UpdateLayout();

            RenderTargetBitmap rtb = new RenderTargetBitmap(1170, 750, 144, 144, PixelFormats.Pbgra32);
            rtb.Render(_rootCard);

            PngBitmapEncoder encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(rtb));
            using (FileStream fs = new FileStream(outPath, FileMode.Create, FileAccess.Write))
            {
                encoder.Save(fs);
            }
        }
    }
}
