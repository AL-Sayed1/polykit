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
    public partial class InstallerWindow : Window
    {
        private readonly InstallLaunchOptions _opts;
        private Border _rootCard;
        private Ellipse _ambientGlow1;
        private Ellipse _ambientGlow2;
        private Grid _screenWelcome;
        private Grid _screenInstalling;
        private Grid _screenReady;
        private Grid _screenUninstall;
        private Canvas _confettiCanvas;

        // Topbar
        private Image _topbarIcon;
        private TextBlock _versionPillText;
        private Button _btnMinimize;
        private Button _btnClose;

        // Welcome Screen
        private Image _heroIcon;
        private TextBlock _installSizeText;
        private Button _btnScopeUser;
        private Button _btnScopeMachine;
        private Border _scopeUserBg;
        private Border _scopeMachineBg;
        private TextBlock _scopeUserTxt;
        private TextBlock _scopeMachineTxt;
        private TextBox _pathBox;
        private Button _btnBrowse;
        private CheckBox _chkDesktop;
        private CheckBox _chkStartMenu;
        private TextBlock _scopeNoteText;
        private Button _btnInstall;

        // Installing Screen
        private Image _installIcon;
        private Border _haloRing;
        private TextBlock _installHeadline;
        private TextBlock _installSubtext;
        private Border _progressFill;
        private Border _progressTrack;
        private TextBlock _progressPctText;
        private TextBlock _tipTitle;
        private TextBlock _tipBody;
        private Border _tipCard;

        // Ready Screen
        private TextBlock _readyHeadline;
        private TextBlock _readySubtext;
        private Button _btnLaunch;
        private Button _btnDoneClose;

        // Uninstall Screen
        private TextBlock _uninstallPathText;
        private Button _btnConfirmUninstall;
        private Button _btnCancelUninstall;
        private StackPanel _uninstallProgressBox;
        private Border _uninstallProgressTrack;
        private Border _uninstallProgressFill;
        private TextBlock _uninstallStatusText;
        private Button _btnUninstallFinish;
        private CheckBox _chkRemoveData;

        private bool _systemWide = false;
        private string _installedPath;
        private DispatcherTimer _tipTimer;
        private int _tipIndex = 0;
        private bool _isBusy = false;

        private const string RESOURCE_XAML = "polykit.window.xaml";

        private static Border LoadRootCard()
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(RESOURCE_XAML))
            {
                if (s == null) throw new InvalidOperationException("Missing embedded resource: " + RESOURCE_XAML);
                return (Border)XamlReader.Load(s);
            }
        }

        public InstallerWindow(InstallLaunchOptions opts)
        {
            _opts = opts ?? new InstallLaunchOptions();

            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            Width = 816;
            Height = 536;
            Title = "PolyKit Setup";

            _rootCard = LoadRootCard();
            _rootCard.Effect = new DropShadowEffect
            {
                Color = Colors.Black,
                BlurRadius = 28,
                ShadowDepth = 6,
                Opacity = 0.62
            };

            Grid outerContainer = new Grid();
            outerContainer.Margin = new Thickness(18);
            outerContainer.Children.Add(_rootCard);
            Content = outerContainer;

            BindNamedControls();

            BitmapImage appIcon = Program.LoadEmbeddedIcon();
            if (appIcon != null)
            {
                Icon = appIcon;
                _topbarIcon.Source = appIcon;
                _heroIcon.Source = appIcon;
                _installIcon.Source = appIcon;
            }

            BuildFeatureCards();
            ShowTip(0);
            ((TextBlock)_rootCard.FindName("ReadyTip")).Text = InstallerHints.ReadyTip;
            _versionPillText.Text = "v" + Program.GetAppVersion();
            _installSizeText.Text = Program.GetInstallSizeBadgeText();

            SetScope(_opts.SystemWide, false);
            if (!string.IsNullOrEmpty(_opts.TargetDir))
            {
                _pathBox.Text = _opts.TargetDir;
            }
            _chkDesktop.IsChecked = _opts.CreateDesktop;
            _chkStartMenu.IsChecked = _opts.CreateStartMenu;

            string currentExeDir = System.IO.Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            _installedPath = !string.IsNullOrEmpty(_opts.TargetDir)
                ? _opts.TargetDir
                : (string.IsNullOrEmpty(currentExeDir) ? Program.GetUserInstallDir() : currentExeDir);
            _uninstallPathText.Text = _installedPath;

            WireEvents();
            StartAmbientAnimations();

            if (_opts.UninstallMode)
            {
                Title = "Uninstall PolyKit";
                ShowScreen(_screenUninstall);
            }
            else if (_opts.ElevatedInstall)
            {
                ShowScreen(_screenInstalling);
            }
            else
            {
                ShowScreen(_screenWelcome);
            }
        }

        public void HandlePostShowActions()
        {
            if (_opts.ElevatedInstall)
            {
                StartInstallWorker(
                    _installedPath,
                    _opts.SystemWide || Program.PathNeedsElevation(_installedPath),
                    _opts.CreateDesktop,
                    _opts.CreateStartMenu);
            }
            else if (_opts.ElevatedUninstall)
            {
                StartUninstallWorker(true, _opts.RemoveUserData);
            }
        }

        private static Brush HexBrush(string hex)
        {
            return (Brush)new BrushConverter().ConvertFromString(hex);
        }

        private static TextBlock CardText(string text, string font, double size, string colour)
        {
            return new TextBlock
            {
                Text = text,
                FontFamily = new FontFamily(font),
                FontSize = size,
                Foreground = HexBrush(colour),
                TextWrapping = TextWrapping.Wrap
            };
        }

        // The Welcome screen's cards: accent dot, title and one line, from InstallerHints.
        private void BuildFeatureCards()
        {
            StackPanel host = (StackPanel)_rootCard.FindName("FeatureCards");
            for (int i = 0; i < InstallerHints.FeatureCards.Length; i++)
            {
                string[] card = InstallerHints.FeatureCards[i];

                StackPanel text = new StackPanel { Width = 300 };
                text.Children.Add(CardText(card[0], "Segoe UI Semibold", 12.5, "#F3EDE5"));
                TextBlock body = CardText(card[1], "Segoe UI", 11, "#9E9084");
                body.Margin = new Thickness(0, 1, 0, 0);
                text.Children.Add(body);

                StackPanel row = new StackPanel { Orientation = Orientation.Horizontal };
                row.Children.Add(new Ellipse
                {
                    Width = 9,
                    Height = 9,
                    Fill = HexBrush(card[2]),
                    VerticalAlignment = VerticalAlignment.Center,
                    Margin = new Thickness(0, 0, 12, 0)
                });
                row.Children.Add(text);

                host.Children.Add(new Border
                {
                    Background = HexBrush("#B81D1815"),
                    BorderBrush = HexBrush("#2E2620"),
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(12),
                    Padding = new Thickness(13, 10, 13, 10),
                    Margin = new Thickness(0, 0, 0, i + 1 < InstallerHints.FeatureCards.Length ? 9 : 0),
                    Child = row
                });
            }
        }

        private void ShowTip(int index)
        {
            _tipIndex = index;
            _tipTitle.Text = InstallerHints.Tips[index][0];
            _tipBody.Text = InstallerHints.Tips[index][1];
        }

        private void BindNamedControls()
        {
            _ambientGlow1 = (Ellipse)_rootCard.FindName("AmbientGlow1");
            _ambientGlow2 = (Ellipse)_rootCard.FindName("AmbientGlow2");
            _screenWelcome = (Grid)_rootCard.FindName("ScreenWelcome");
            _screenInstalling = (Grid)_rootCard.FindName("ScreenInstalling");
            _screenReady = (Grid)_rootCard.FindName("ScreenReady");
            _screenUninstall = (Grid)_rootCard.FindName("ScreenUninstall");
            _confettiCanvas = (Canvas)_rootCard.FindName("ConfettiCanvas");

            _topbarIcon = (Image)_rootCard.FindName("TopbarIcon");
            _versionPillText = (TextBlock)_rootCard.FindName("VersionPillText");
            _btnMinimize = (Button)_rootCard.FindName("BtnMinimize");
            _btnClose = (Button)_rootCard.FindName("BtnClose");

            _heroIcon = (Image)_rootCard.FindName("HeroIcon");
            _installSizeText = (TextBlock)_rootCard.FindName("InstallSizeText");
            _btnScopeUser = (Button)_rootCard.FindName("BtnScopeUser");
            _btnScopeMachine = (Button)_rootCard.FindName("BtnScopeMachine");
            _scopeUserBg = (Border)_rootCard.FindName("ScopeUserBg");
            _scopeMachineBg = (Border)_rootCard.FindName("ScopeMachineBg");
            _scopeUserTxt = (TextBlock)_rootCard.FindName("ScopeUserTxt");
            _scopeMachineTxt = (TextBlock)_rootCard.FindName("ScopeMachineTxt");
            _pathBox = (TextBox)_rootCard.FindName("PathBox");
            _btnBrowse = (Button)_rootCard.FindName("BtnBrowse");
            _chkDesktop = (CheckBox)_rootCard.FindName("ChkDesktop");
            _chkStartMenu = (CheckBox)_rootCard.FindName("ChkStartMenu");
            _scopeNoteText = (TextBlock)_rootCard.FindName("ScopeNoteText");
            _btnInstall = (Button)_rootCard.FindName("BtnInstall");

            _installIcon = (Image)_rootCard.FindName("InstallIcon");
            _haloRing = (Border)_rootCard.FindName("HaloRing");
            _installHeadline = (TextBlock)_rootCard.FindName("InstallHeadline");
            _installSubtext = (TextBlock)_rootCard.FindName("InstallSubtext");
            _progressTrack = (Border)_rootCard.FindName("ProgressTrack");
            _progressFill = (Border)_rootCard.FindName("ProgressFill");
            _progressPctText = (TextBlock)_rootCard.FindName("ProgressPctText");
            _tipCard = (Border)_rootCard.FindName("TipCard");
            _tipTitle = (TextBlock)_rootCard.FindName("TipTitle");
            _tipBody = (TextBlock)_rootCard.FindName("TipBody");

            _readyHeadline = (TextBlock)_rootCard.FindName("ReadyHeadline");
            _readySubtext = (TextBlock)_rootCard.FindName("ReadySubtext");
            _btnLaunch = (Button)_rootCard.FindName("BtnLaunch");
            _btnDoneClose = (Button)_rootCard.FindName("BtnDoneClose");

            _uninstallPathText = (TextBlock)_rootCard.FindName("UninstallPathText");
            _btnCancelUninstall = (Button)_rootCard.FindName("BtnCancelUninstall");
            _btnConfirmUninstall = (Button)_rootCard.FindName("BtnConfirmUninstall");
            _uninstallProgressBox = (StackPanel)_rootCard.FindName("UninstallProgressBox");
            _uninstallProgressTrack = (Border)_rootCard.FindName("UninstallProgressTrack");
            _uninstallProgressFill = (Border)_rootCard.FindName("UninstallProgressFill");
            _uninstallStatusText = (TextBlock)_rootCard.FindName("UninstallStatusText");
            _btnUninstallFinish = (Button)_rootCard.FindName("BtnUninstallFinish");
            _chkRemoveData = (CheckBox)_rootCard.FindName("ChkRemoveData");
        }

        private void SetScope(bool systemWide, bool preserveCustomPath)
        {
            _systemWide = systemWide;

            SolidColorBrush activeBg = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#362216"));
            SolidColorBrush activeBorder = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#7D4625"));
            SolidColorBrush activeText = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#FAF3EC"));
            SolidColorBrush inactiveText = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#9E9084"));

            if (_systemWide)
            {
                _scopeUserBg.Background = Brushes.Transparent;
                _scopeUserBg.BorderBrush = Brushes.Transparent;
                _scopeUserTxt.Foreground = inactiveText;

                _scopeMachineBg.Background = activeBg;
                _scopeMachineBg.BorderBrush = activeBorder;
                _scopeMachineTxt.Foreground = activeText;

                _scopeNoteText.Text = "System-wide install in Program Files — Windows will prompt for admin approval.";
                string cur = (_pathBox.Text ?? "").Trim();
                if (!preserveCustomPath || string.IsNullOrEmpty(cur) || string.Equals(cur, Program.GetUserInstallDir(), StringComparison.OrdinalIgnoreCase))
                {
                    _pathBox.Text = Program.GetMachineInstallDir();
                }
            }
            else
            {
                _scopeMachineBg.Background = Brushes.Transparent;
                _scopeMachineBg.BorderBrush = Brushes.Transparent;
                _scopeMachineTxt.Foreground = inactiveText;

                _scopeUserBg.Background = activeBg;
                _scopeUserBg.BorderBrush = activeBorder;
                _scopeUserTxt.Foreground = activeText;

                _scopeNoteText.Text = "Per-user install — no admin rights needed. Sessions stay stored locally.";
                string cur = (_pathBox.Text ?? "").Trim();
                if (!preserveCustomPath || string.IsNullOrEmpty(cur) || string.Equals(cur, Program.GetMachineInstallDir(), StringComparison.OrdinalIgnoreCase))
                {
                    _pathBox.Text = Program.GetUserInstallDir();
                }
            }
        }

        private void WireEvents()
        {
            Grid titleBar = (Grid)_rootCard.FindName("TitleBar");
            titleBar.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e)
            {
                if (e.LeftButton == MouseButtonState.Pressed)
                {
                    try { DragMove(); } catch { }
                }
            };

            _btnMinimize.Click += delegate(object sender, RoutedEventArgs e)
            {
                WindowState = WindowState.Minimized;
            };

            _btnClose.Click += delegate(object sender, RoutedEventArgs e)
            {
                if (_isBusy) return;
                Application.Current.Shutdown();
            };

            _btnScopeUser.Click += delegate(object sender, RoutedEventArgs e)
            {
                SetScope(false, true);
            };

            _btnScopeMachine.Click += delegate(object sender, RoutedEventArgs e)
            {
                SetScope(true, true);
            };

            _btnBrowse.Click += delegate(object sender, RoutedEventArgs e)
            {
                using (System.Windows.Forms.FolderBrowserDialog dlg = new System.Windows.Forms.FolderBrowserDialog())
                {
                    dlg.Description = "Choose a folder to install PolyKit";
                    dlg.SelectedPath = _pathBox.Text;
                    dlg.ShowNewFolderButton = true;
                    WindowInteropHelper helper = new WindowInteropHelper(this);
                    if (dlg.ShowDialog(new Win32HwndWrapper(helper.Handle)) == System.Windows.Forms.DialogResult.OK)
                    {
                        string chosen = dlg.SelectedPath.TrimEnd('\\');
                        if (!chosen.EndsWith("\\PolyKit", StringComparison.OrdinalIgnoreCase) &&
                            !string.Equals(System.IO.Path.GetFileName(chosen), "PolyKit", StringComparison.OrdinalIgnoreCase))
                        {
                            chosen = System.IO.Path.Combine(chosen, "PolyKit");
                        }
                        _pathBox.Text = chosen;
                        if (Program.PathNeedsElevation(chosen) && !_systemWide)
                        {
                            SetScope(true, true);
                        }
                    }
                }
            };

            _btnInstall.Click += delegate(object sender, RoutedEventArgs e)
            {
                BeginInstall();
            };

            _btnLaunch.Click += delegate(object sender, RoutedEventArgs e)
            {
                try
                {
                    string targetExe = System.IO.Path.Combine(_installedPath, "PolyKit.exe");
                    if (File.Exists(targetExe))
                    {
                        ProcessStartInfo psi = new ProcessStartInfo();
                        psi.FileName = targetExe;
                        psi.WorkingDirectory = _installedPath;
                        psi.UseShellExecute = true;
                        Process.Start(psi);
                    }
                }
                catch { }
                Application.Current.Shutdown();
            };

            _btnDoneClose.Click += delegate(object sender, RoutedEventArgs e)
            {
                Application.Current.Shutdown();
            };

            _btnCancelUninstall.Click += delegate(object sender, RoutedEventArgs e)
            {
                if (_isBusy) return;
                Application.Current.Shutdown();
            };

            _btnConfirmUninstall.Click += delegate(object sender, RoutedEventArgs e)
            {
                BeginUninstall();
            };

            _btnUninstallFinish.Click += delegate(object sender, RoutedEventArgs e)
            {
                Application.Current.Shutdown();
            };
        }

        private void ShowScreen(Grid screen)
        {
            _screenWelcome.Visibility = Visibility.Collapsed;
            _screenInstalling.Visibility = Visibility.Collapsed;
            _screenReady.Visibility = Visibility.Collapsed;
            _screenUninstall.Visibility = Visibility.Collapsed;

            screen.Opacity = 0;
            screen.Visibility = Visibility.Visible;
            DoubleAnimation fade = new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220));
            fade.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
            screen.BeginAnimation(OpacityProperty, fade);
        }

        private bool TryElevateAndRelaunch(string args)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = Assembly.GetExecutingAssembly().Location;
                psi.Arguments = args;
                psi.Verb = "runas";
                psi.UseShellExecute = true;
                Process.Start(psi);
                Application.Current.Shutdown();
                return true;
            }
            catch (Win32Exception ex)
            {
                if (ex.NativeErrorCode == 1223)
                {
                    // User cancelled UAC prompt
                    return false;
                }
                MessageBox.Show(this, ex.Message, "Administrator Approval Required", MessageBoxButton.OK, MessageBoxImage.Warning);
                return false;
            }
        }

        private void BeginInstall()
        {
            string targetDir = (_pathBox.Text ?? "").Trim();
            if (string.IsNullOrEmpty(targetDir))
            {
                targetDir = _systemWide ? Program.GetMachineInstallDir() : Program.GetUserInstallDir();
            }

            _installedPath = targetDir;
            bool systemWide = _systemWide || Program.PathNeedsElevation(targetDir);
            bool addDesktop = _chkDesktop.IsChecked == true;
            bool addStartMenu = _chkStartMenu.IsChecked == true;

            if (systemWide && !Program.IsRunningAsAdmin())
            {
                string elevatedArgs = string.Format(
                    "--elevated-install --scope machine --dir \"{0}\" --desktop {1} --startmenu {2}",
                    targetDir.TrimEnd('\\'),
                    addDesktop ? "1" : "0",
                    addStartMenu ? "1" : "0");
                TryElevateAndRelaunch(elevatedArgs);
                return;
            }

            StartInstallWorker(targetDir, systemWide, addDesktop, addStartMenu);
        }

        private void StartInstallWorker(string targetDir, bool systemWide, bool addDesktop, bool addStartMenu)
        {
            _isBusy = true;
            _btnClose.IsEnabled = false;
            ShowScreen(_screenInstalling);
            StartInstallVisualEffects();

            Thread worker = new Thread(delegate()
            {
                try
                {
                    Program.PerformInstallCore(
                        targetDir,
                        systemWide,
                        addDesktop,
                        addStartMenu,
                        false,
                        delegate(int pct, string msg)
                        {
                            Dispatcher.BeginInvoke(new Action(delegate()
                            {
                                UpdateInstallProgress(pct, msg);
                            }));
                        });

                    Dispatcher.BeginInvoke(new Action(delegate()
                    {
                        _isBusy = false;
                        _btnClose.IsEnabled = true;
                        StopInstallVisualEffects();
                        ShowScreen(_screenReady);
                        SpawnCelebrationConfetti();
                    }));
                }
                catch (Exception ex)
                {
                    Dispatcher.BeginInvoke(new Action(delegate()
                    {
                        _isBusy = false;
                        _btnClose.IsEnabled = true;
                        StopInstallVisualEffects();
                        MessageBox.Show(
                            this,
                            "PolyKit could not complete installation:\n\n" + ex.Message,
                            "PolyKit Setup Error",
                            MessageBoxButton.OK,
                            MessageBoxImage.Error);
                        ShowScreen(_screenWelcome);
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }

        private void BeginUninstall()
        {
            bool systemWide = Program.DetectSystemWideInstall(_installedPath);
            bool removeData = _opts.RemoveUserData || (_chkRemoveData != null && _chkRemoveData.IsChecked == true);
            if (systemWide && !Program.IsRunningAsAdmin())
            {
                string elevatedArgs = string.Format("--uninstall --elevated-uninstall --dir \"{0}\"", _installedPath.TrimEnd('\\'));
                if (removeData) elevatedArgs += " --remove-data";
                TryElevateAndRelaunch(elevatedArgs);
                return;
            }

            StartUninstallWorker(systemWide, removeData);
        }

        private void StartUninstallWorker(bool systemWide, bool removeData)
        {
            _isBusy = true;
            if (_chkRemoveData != null) _chkRemoveData.IsEnabled = false;
            _btnClose.IsEnabled = false;
            StackPanel row = (StackPanel)_rootCard.FindName("UninstallActionRow");
            row.Visibility = Visibility.Collapsed;
            _uninstallProgressBox.Visibility = Visibility.Visible;

            string dir = _installedPath;
            Thread worker = new Thread(delegate()
            {
                try
                {
                    Program.PerformUninstallCore(dir, systemWide, removeData, delegate(int pct, string msg)
                    {
                        Dispatcher.BeginInvoke(new Action(delegate()
                        {
                            _uninstallStatusText.Text = msg;
                            double trackW = _uninstallProgressTrack.ActualWidth > 0 ? _uninstallProgressTrack.ActualWidth : 432;
                            _uninstallProgressFill.Width = Math.Max(16, (trackW * pct) / 100.0);
                        }));
                    });

                    Dispatcher.BeginInvoke(new Action(delegate()
                    {
                        _isBusy = false;
                        _btnClose.IsEnabled = true;
                        _btnUninstallFinish.Visibility = Visibility.Visible;
                    }));
                }
                catch (Exception ex)
                {
                    Dispatcher.BeginInvoke(new Action(delegate()
                    {
                        _isBusy = false;
                        _btnClose.IsEnabled = true;
                        MessageBox.Show(this, ex.Message, "Uninstall Error", MessageBoxButton.OK, MessageBoxImage.Error);
                        row.Visibility = Visibility.Visible;
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }
    }
}
